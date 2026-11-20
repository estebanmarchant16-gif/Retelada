import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { mensajeError } from '../lib/errores';
import { clp } from '../lib/constantes';
import { precioPlan } from '../lib/planes';

// Campos editables: [columna, etiqueta, tipo, ayuda]
const CAMPOS = [
  ['nombre', 'Nombre visible', 'text'],
  ['descripcion', 'Descripción', 'textarea'],
  ['precio_mensual', 'Precio (CLP por período)', 'precio', 'Vacío = "por definir": el plan se muestra pero no se puede contratar.'],
  ['duracion_dias', 'Duración del período (días)', 'number'],
  ['radio_max_m', 'Radio máximo de búsqueda (metros)', 'number', 'Entre 500 y 20.000.'],
  ['reservas_simultaneas', 'Reservas a la vez', 'number'],
  ['espera_nuevos_h', 'Horas de espera para ver lotes nuevos', 'number', '0 = los ve apenas se publican.'],
  ['prioridad_reclamos', 'Prioridad de reclamos (0 a 9)', 'number'],
  ['ve_precio_referencia', 'Ve el precio de referencia de mercado', 'check'],
  ['insignia', 'Insignia visible para los vendedores', 'check'],
  ['disponible', 'Se puede contratar', 'check'],
];

function EditorPlan({ plan, resumen, onGuardado, onError }) {
  const [f, setF] = useState(plan);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => setF(plan), [plan]);
  const basico = plan.codigo === 'free';

  const cambiar = (campo, tipo) => (e) => {
    let v = tipo === 'check' ? e.target.checked : e.target.value;
    if (tipo === 'number') v = v === '' ? '' : Number(v);
    if (tipo === 'precio') v = v === '' ? null : Number(v);
    setF({ ...f, [campo]: v });
  };

  const guardar = async () => {
    setGuardando(true);
    const cambios = Object.fromEntries(
      CAMPOS.filter(([c]) => !(basico && ['precio_mensual', 'disponible', 'duracion_dias'].includes(c))).map(([c]) => [c, f[c]]),
    );
    const { error } = await supabase.from('plan').update(cambios).eq('codigo', plan.codigo);
    setGuardando(false);
    if (error) return onError(mensajeError(error));
    onGuardado(`Plan ${f.nombre} guardado.`);
  };

  return (
    <div className="panel">
      <h2>{plan.nombre}</h2>
      <p className="tenue chico">
        {precioPlan(plan)}
        {resumen && ` · ${resumen.activas} activas · ${clp(resumen.ingresos_30d)} en 30 días`}
      </p>
      {CAMPOS.map(([campo, etiqueta, tipo, ayuda]) => {
        if (basico && ['precio_mensual', 'disponible', 'duracion_dias'].includes(campo)) return null;
        const id = `${plan.codigo}-${campo}`;
        if (tipo === 'check')
          return (
            <label key={campo} className="casilla" htmlFor={id}>
              <input id={id} type="checkbox" checked={Boolean(f[campo])} onChange={cambiar(campo, tipo)} /> {etiqueta}
            </label>
          );
        return (
          <label key={campo} htmlFor={id}>
            {etiqueta}
            {tipo === 'textarea' ? (
              <textarea id={id} rows={2} maxLength={200} value={f[campo] ?? ''} onChange={cambiar(campo, tipo)} />
            ) : (
              <input
                id={id}
                type={tipo === 'text' ? 'text' : 'number'}
                min={0}
                value={f[campo] ?? ''}
                onChange={cambiar(campo, tipo)}
              />
            )}
            {ayuda && <span className="tenue chico"> {ayuda}</span>}
          </label>
        );
      })}
      {basico && <p className="tenue chico">El plan Básico siempre es gratis.</p>}
      <button className="btn btn--primario btn--chico" style={{ marginTop: 12 }} disabled={guardando} onClick={guardar}>
        {guardando ? 'Guardando…' : 'Guardar'}
      </button>
    </div>
  );
}

// Pestaña de Administración: precios y beneficios de los planes (sin tocar código)
export default function PlanesAdmin({ onError }) {
  const [planes, setPlanes] = useState([]);
  const [resumen, setResumen] = useState({});
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    const [{ data, error }, { data: r }] = await Promise.all([
      supabase.from('plan').select('*').order('orden'),
      supabase.rpc('resumen_planes'),
    ]);
    if (error) return onError(mensajeError(error));
    setPlanes(data);
    setResumen(Object.fromEntries((r ?? []).map((x) => [x.codigo, x])));
  }, [onError]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  if (planes.length === 0) return <p className="vacio">Aún no están instalados los planes (script 10_planes.sql).</p>;
  return (
    <>
      <p className="tenue">
        Los cambios se aplican de inmediato. Quien ya pagó mantiene el período que compró; el precio nuevo rige para los
        próximos pagos.
      </p>
      {aviso && <p className="alerta alerta--ok">{aviso}</p>}
      <div className="editor-planes">
        {planes.map((p) => (
          <EditorPlan
            key={p.codigo}
            plan={p}
            resumen={resumen[p.codigo]}
            onError={onError}
            onGuardado={(m) => {
              setAviso(m);
              cargar();
            }}
          />
        ))}
      </div>
    </>
  );
}
