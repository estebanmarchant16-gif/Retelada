import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabase';
import { mensajeError } from '../lib/errores';
import { fecha } from '../lib/constantes';
import { CATEGORIAS_REPORTE } from './Reportar';

const ACCIONES = {
  lote_a_revision: 'Lote enviado a revisión automáticamente (3 reportes)',
  ninguna: 'Aprobado sin medidas',
  lote_retirado: 'Lote retirado',
  usuario_suspendido: 'Cuenta suspendida',
  descartado: 'Descartado',
};

function Reporte({ r, otros = [], onListo, onError }) {
  const [resolucion, setResolucion] = useState('');
  const [trabajando, setTrabajando] = useState(false);

  const resolver = async (decision, accion = null) => {
    if (resolucion.trim().length < 5) return onError('Escribe brevemente la resolución.');
    setTrabajando(true);
    const { error } = await supabase.rpc('resolver_reporte', {
      p_id_reporte: r.id_reporte,
      p_decision: decision,
      p_accion: accion,
      p_resolucion: resolucion,
    });
    setTrabajando(false);
    if (error) return onError(mensajeError(error));
    onListo('Reporte resuelto.');
  };

  const reactivar = async () => {
    const { error } = await supabase.rpc('reactivar_usuario', { p_id_usuario: r.id_reportado });
    if (error) return onError(mensajeError(error));
    onListo(`Cuenta de ${r.nombre_reportado} reactivada. Sus lotes quedaron en "Lotes por revisar".`);
  };

  const pendiente = r.estado === 'pendiente';
  return (
    <article className="panel reporte-admin">
      <div className="reserva-tarjeta__cabecera">
        <strong>
          {CATEGORIAS_REPORTE[r.categoria] ?? r.categoria} ·{' '}
          {r.tipo === 'publicacion' ? (
            <Link to={`/lote/${r.id_publicacion}`}>Lote: {r.titulo}</Link>
          ) : r.rol_reportado === 'vendedor' ? (
            <Link to={`/vendedor/${r.id_reportado}`}>Vendedor: {r.nombre_reportado}</Link>
          ) : (
            <>Comprador: {r.nombre_reportado}</>
          )}
        </strong>
        <span className={`insignia ${pendiente ? 'insignia--en_revision' : 'insignia--pausada'}`}>
          {pendiente ? `Pendiente${r.pendientes_objetivo > 1 ? ` (${r.pendientes_objetivo} reportes)` : ''}` : r.estado === 'aprobado' ? 'Aprobado' : 'Descartado'}
        </span>
      </div>
      <p className="tenue chico">
        Reportado por {r.denunciante} · {fecha(r.creado_en)}
        {r.tipo === 'publicacion' && ` · Vendedor: ${r.nombre_reportado}`}
        {r.estado_publicacion && ` · Lote ${r.estado_publicacion.replace('_', ' ')}`}
        {r.estado_reportado === 'suspendido' && ' · Cuenta suspendida'}
      </p>
      <p className="pre">{r.motivo}</p>
      {otros.map((o) => (
        <p key={o.id_reporte} className="pre chico">
          <span className="tenue">{o.denunciante} · {CATEGORIAS_REPORTE[o.categoria] ?? o.categoria}:</span> {o.motivo}
        </p>
      ))}
      {r.accion && <p className="chico">{ACCIONES[r.accion] ?? r.accion}{r.resolucion && `: ${r.resolucion}`}</p>}

      {pendiente && (
        <>
          <label className="chico">
            Resolución (queda registrada)
            <input value={resolucion} maxLength={300} onChange={(e) => setResolucion(e.target.value)} />
          </label>
          <div className="reporte-admin__acciones">
            <button className="btn btn--secundario btn--chico" disabled={trabajando} onClick={() => resolver('descartar')}>
              Descartar
            </button>
            <button className="btn btn--secundario btn--chico" disabled={trabajando} onClick={() => resolver('aprobar', 'ninguna')}>
              Aprobar sin medidas
            </button>
            {r.tipo === 'publicacion' && (
              <button className="btn btn--peligro btn--chico" disabled={trabajando} onClick={() => resolver('aprobar', 'lote_retirado')}>
                Retirar lote
              </button>
            )}
            {r.estado_reportado !== 'suspendido' && (
              <button
                className="btn btn--peligro btn--chico"
                disabled={trabajando}
                onClick={() => resolver('aprobar', 'usuario_suspendido')}
              >
                Suspender cuenta de {r.nombre_reportado}
              </button>
            )}
          </div>
          <p className="tenue chico">La decisión se aplica a todos los reportes pendientes sobre el mismo lote o usuario.</p>
        </>
      )}
      {!pendiente && r.estado_reportado === 'suspendido' && (
        <div className="acciones">
          <button className="btn btn--secundario btn--chico" onClick={reactivar}>
            Reactivar cuenta
          </button>
        </div>
      )}
    </article>
  );
}

// Pestaña de Administración: reportes de publicaciones y usuarios (RF-14, RN-03)
export default function ReportesAdmin({ onError, onCantidad }) {
  const [reportes, setReportes] = useState([]);
  const [aviso, setAviso] = useState('');
  const [verResueltos, setVerResueltos] = useState(false);

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.rpc('reportes_admin');
    if (error) return onError(mensajeError(error));
    setReportes(data);
    onCantidad?.(new Set(data.filter((r) => r.estado === 'pendiente').map((r) => r.id_publicacion ?? r.id_reportado)).size);
  }, [onError, onCantidad]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Un reporte pendiente por objetivo (lote o usuario): la decisión se aplica a todos
  const vistos = new Set();
  const pendientes = reportes.filter((r) => {
    if (r.estado !== 'pendiente') return false;
    const clave = r.id_publicacion ?? r.id_reportado;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
  const resueltos = reportes.filter((r) => r.estado !== 'pendiente');

  return (
    <div className="lista-revision">
      {aviso && <p className="alerta alerta--ok">{aviso}</p>}
      {pendientes.length === 0 && <p className="vacio">No hay reportes pendientes.</p>}
      {pendientes.map((r) => (
        <Reporte
          key={r.id_reporte}
          r={r}
          otros={reportes.filter(
            (o) => o.estado === 'pendiente' && o.id_reporte !== r.id_reporte && (o.id_publicacion ?? o.id_reportado) === (r.id_publicacion ?? r.id_reportado),
          )}
          onError={onError}
          onListo={(m) => {
            setAviso(m);
            cargar();
          }}
        />
      ))}
      {resueltos.length > 0 && (
        <details open={verResueltos} onToggle={(e) => setVerResueltos(e.target.open)}>
          <summary className="tenue">Resueltos ({resueltos.length})</summary>
          <div className="lista-revision" style={{ marginTop: 10 }}>
            {resueltos.map((r) => (
              <Reporte key={r.id_reporte} r={r} onError={onError} onListo={(m) => { setAviso(m); cargar(); }} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
