import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../supabase';
import { useAuth } from '../context/AuthContext';
import { contratarPlan, conciliarPagos } from '../lib/pagos';
import { ORDEN_PLAN, beneficios, dia, esPago, precioPlan } from '../lib/planes';

// Mensajes al volver de Mercado Pago (?r=). El estado real se lee de la base de datos.
const RESULTADOS = {
  activada: ['ok', 'Pago aprobado: tu plan ya está activo.'],
  ya_registrado: ['ok', 'Tu pago está registrado y tu plan está activo.'],
  rechazado: ['error', 'Mercado Pago rechazó el pago. No se hizo ningún cobro.'],
  anulado: ['info', 'Saliste de Mercado Pago sin pagar. No se hizo ningún cobro.'],
  devuelto: ['info', 'El pago no coincidía con el precio del plan, así que lo devolvimos a tu medio de pago.'],
  devolucion_pendiente: ['info', 'El pago no coincidía con el precio del plan. La devolución quedó registrada y se completará automáticamente.'],
  en_curso: ['info', 'Tu pago aún se está procesando. Revisa esta página en unos minutos.'],
  pendiente: ['info', 'Mercado Pago no respondió a tiempo. Si pagaste, tu plan se activará solo en unos minutos: no pagues de nuevo.'],
};
const ESTADO_SUSC = { activa: 'Activa', vencida: 'Vencida', cancelada: 'Cancelada' };

function TarjetaPlan({ p, plan, puedeContratar, trabajando, onContratar }) {
  const actual = plan?.codigo === p.codigo;
  const orden = ORDEN_PLAN[p.codigo];
  const ordenActual = ORDEN_PLAN[plan?.codigo ?? 'free'];
  const sinPrecio = p.precio_mensual == null || !p.disponible;

  let boton = null;
  if (esPago(p.codigo) && puedeContratar) {
    if (sinPrecio) boton = <button className="btn btn--secundario btn--ancho" disabled>Próximamente</button>;
    else if (orden < ordenActual)
      boton = <button className="btn btn--secundario btn--ancho" disabled>Disponible cuando termine tu plan</button>;
    else
      boton = (
        <button
          className={`btn btn--ancho ${p.codigo === 'premium' ? 'btn--primario' : 'btn--secundario'}`}
          disabled={Boolean(trabajando)}
          onClick={() => onContratar(p)}
        >
          {trabajando === p.codigo
            ? 'Abriendo Mercado Pago…'
            : actual
              ? `Renovar (+${p.duracion_dias} días)`
              : orden > ordenActual && ordenActual > 1
                ? `Mejorar a ${p.nombre}`
                : `Contratar ${p.nombre}`}
        </button>
      );
  }

  return (
    <article className={`plan ${p.codigo === 'premium' ? 'plan--destacado' : ''} ${actual ? 'plan--actual' : ''}`}>
      {p.codigo === 'premium' && <span className="plan__cinta">El más completo</span>}
      <h2 className="plan__nombre">{p.nombre}</h2>
      <p className="plan__precio">{precioPlan(p)}</p>
      <p className="tenue plan__descripcion">{p.descripcion}</p>
      <ul className="plan__beneficios">
        {beneficios(p).map(([texto, incluido]) => (
          <li key={texto} className={incluido ? '' : 'plan__no'}>
            <span aria-hidden="true">{incluido ? '✓' : '—'}</span>
            <span>
              {incluido ? '' : <span className="sr-solo">No incluye: </span>}
              {texto}
            </span>
          </li>
        ))}
      </ul>
      {actual && (
        <p className="plan__vigente">
          Tu plan{plan.vence_en ? ` · vigente hasta el ${dia(plan.vence_en)}` : ''}
        </p>
      )}
      {boton}
    </article>
  );
}

export default function Planes() {
  const { usuario, esComprador, esVendedor, planes, plan, recargarPerfil } = useAuth();
  const [params, setParams] = useSearchParams();
  const [trabajando, setTrabajando] = useState('');
  const [error, setError] = useState('');
  const [historial, setHistorial] = useState([]);
  const resultado = RESULTADOS[params.get('r')];

  useEffect(() => {
    if (!esComprador) return;
    let vivo = true;
    // Al volver de Mercado Pago el plan puede haber cambiado: se concilia y se recarga
    (params.get('r') ? conciliarPagos() : Promise.resolve())
      .then(() => recargarPerfil())
      .then(() =>
        supabase.from('suscripcion').select('id_suscripcion, nivel, inicio, fin, estado').order('inicio', { ascending: false }).limit(12),
      )
      .then(({ data }) => vivo && setHistorial(data ?? []));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esComprador]);

  const contratar = async (p) => {
    setError('');
    setParams({}, { replace: true });
    setTrabajando(p.codigo);
    try {
      if ((await contratarPlan(p.codigo)) === 'activada') {
        setTrabajando('');
        setParams({ r: 'activada' }, { replace: true });
        recargarPerfil();
      }
    } catch (e) {
      setTrabajando('');
      setError(e.message);
    }
  };

  const nombrePlan = (codigo) => planes.find((p) => p.codigo === codigo)?.nombre ?? codigo;

  return (
    <div className="contenedor seccion">
      <h1>Planes para compradores</h1>
      <p className="tenue">
        Publicar lotes siempre es gratis. Si compras seguido, un plan te deja buscar más lejos, tener más reservas a la vez y
        ver primero los lotes nuevos.
      </p>

      {resultado && <p className={`alerta alerta--${resultado[0]}`}>{resultado[1]}</p>}
      {error && <p className="alerta alerta--error">{error}</p>}
      {esVendedor && (
        <p className="alerta alerta--info">Los planes son para cuentas de comprador. Como vendedor, publicar no tiene costo.</p>
      )}

      {planes.length === 0 ? (
        <p className="vacio">Los planes estarán disponibles pronto.</p>
      ) : (
        <div className="planes">
          {planes.map((p) => (
            <TarjetaPlan
              key={p.codigo}
              p={p}
              plan={esComprador ? plan : null}
              puedeContratar={esComprador}
              trabajando={trabajando}
              onContratar={contratar}
            />
          ))}
        </div>
      )}

      {!usuario && (
        <p className="centrado">
          <Link to="/registro" className="btn btn--primario">
            Crear cuenta de comprador
          </Link>{' '}
          <Link to="/ingresar" state={{ desde: '/planes' }} className="btn btn--secundario">
            Ya tengo cuenta
          </Link>
        </p>
      )}

      {esComprador && plan && (
        <section className="panel" style={{ marginTop: 24 }}>
          <h2>Tu plan: {plan.nombre}</h2>
          <p>
            Reservas en uso: <strong>{plan.reservas_vigentes ?? 0}</strong> de {plan.reservas_simultaneas}.
            {plan.vence_en && <> Vigente hasta el {dia(plan.vence_en)}.</>}
          </p>
          {plan.siguiente && (
            <p className="tenue">
              Después sigue tu plan {nombrePlan(plan.siguiente)} hasta el {dia(plan.siguiente_hasta)} (los días que te quedaban
              no se pierden al subir de plan).
            </p>
          )}
          {historial.length > 0 && (
            <details>
              <summary className="tenue">Historial de planes ({historial.length})</summary>
              <ul className="historial-planes">
                {historial.map((s) => (
                  <li key={s.id_suscripcion}>
                    {nombrePlan(s.nivel)}: {dia(s.inicio)} → {dia(s.fin)} · {ESTADO_SUSC[s.estado] ?? s.estado}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      <section className="seccion">
        <h2>Preguntas frecuentes</h2>
        <dl className="faq">
          <dt>¿Se renueva solo?</dt>
          <dd>No. Es un pago único por el período del plan. Si pagas de nuevo antes de que termine, se suma al final.</dd>
          <dt>¿Qué pasa si subo de plan?</dt>
          <dd>El plan nuevo empieza de inmediato y los días que te quedaban del plan anterior se corren para después.</dd>
          <dt>¿Cómo pago?</dt>
          <dd>Con Mercado Pago (tarjeta o saldo). Retelada nunca ve ni guarda los datos de tu tarjeta.</dd>
          <dt>¿El cargo de reserva cambia con el plan?</dt>
          <dd>No. El cargo de reserva es el mismo para todos y se devuelve si el lote no corresponde a lo publicado.</dd>
        </dl>
      </section>
    </div>
  );
}
