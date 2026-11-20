import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabase';
import Mensajes from './Mensajes';
import { ESTADOS_RECLAMO, ESTADOS_TRANSACCION, MOTIVOS_RECLAMO, clp, fecha } from '../lib/constantes';
import { conciliarPagos } from '../lib/pagos';
import { mensajeError } from '../lib/errores';

function ReclamoFila({ r, onResuelto, onError }) {
  const [verMensajes, setVerMensajes] = useState(false);
  const [resolucion, setResolucion] = useState('');
  const [modalidad, setModalidad] = useState(r.pagado_webpay > 0 ? 'devolucion' : 'credito');
  const [ocupado, setOcupado] = useState(false);
  const abierto = ['ingresado', 'en_revision'].includes(r.estado);

  // Si Mercado Pago no admite devolver ese pago, el monto se restituye como crédito
  const pasarACredito = async () => {
    if (!window.confirm(`¿Restituir ${clp(r.pagado_webpay)} como crédito en vez de devolverlo por Mercado Pago?`)) return;
    setOcupado(true);
    await conciliarPagos(); // último intento de devolución antes de cambiar la modalidad
    const { error } = await supabase.rpc('reclamo_devolucion_a_credito', { p_id_reclamo: r.id_reclamo });
    setOcupado(false);
    if (error) return onResuelto(mensajeError(error));
    onResuelto('El monto quedó como crédito del comprador.');
  };

  const resolver = async (acoger) => {
    if (resolucion.trim().length < 10) return onError('Escribe la resolución: se le muestra al comprador.');
    setOcupado(true);
    const { data, error } = await supabase.rpc('resolver_reclamo', {
      p_id_reclamo: r.id_reclamo,
      p_acoger: acoger,
      p_modalidad: acoger ? modalidad : null,
      p_resolucion: resolucion,
    });
    if (error) {
      setOcupado(false);
      return onError(mensajeError(error));
    }
    // La devolución por Mercado Pago la ejecuta la función de pagos
    if (data === 'devolucion') await conciliarPagos();
    setOcupado(false);
    onResuelto(
      data === 'rechazado'
        ? 'Reclamo rechazado.'
        : data === 'devolucion'
          ? 'Reclamo acogido: se solicitó la devolución del cargo por Mercado Pago.'
          : 'Reclamo acogido: el cargo quedó como crédito del comprador.',
    );
  };

  return (
    <div className="panel revision">
      <div className="reserva-tarjeta__cabecera">
        <strong>
          {MOTIVOS_RECLAMO[r.motivo]} · {r.titulo}
        </strong>
        <span className={`insignia insignia--reclamo-${r.estado}`}>{ESTADOS_RECLAMO[r.estado]}</span>
      </div>
      <p className="tenue chico">
        Comprador: {r.comprador}
        {r.plan_comprador && r.plan_comprador !== 'Básico' && <span className="insignia insignia--plan">{r.plan_comprador}</span>} · Vendedor: {r.vendedor} · Ingresado {fecha(r.ingresado_en)}
        {r.respondido_en && ` · Respondido ${fecha(r.respondido_en)}`}
      </p>
      <p className="pre">{r.descripcion}</p>
      <dl className="ficha">
        <dt>Reserva</dt>
        <dd>
          {ESTADOS_TRANSACCION[r.estado_transaccion]}
          {r.nota_transaccion && ` · ${r.nota_transaccion}`}
        </dd>
        <dt>Valor del lote</dt>
        <dd>{clp(r.monto_lote)}</dd>
        <dt>Cargo de reserva</dt>
        <dd>
          {clp(r.cargo)} ({clp(r.pagado_webpay)} por Mercado Pago, {clp(r.cargo - r.pagado_webpay)} con crédito)
        </dd>
        {r.resolucion && (
          <>
            <dt>Resolución</dt>
            <dd>
              {r.resolucion}
              {r.modalidad && ` (${r.modalidad === 'devolucion' ? 'devolución por Mercado Pago' : 'crédito'})`}
            </dd>
          </>
        )}
      </dl>
      {r.devolucion === 'hecha' && <p className="alerta alerta--ok">Devolución hecha en Mercado Pago.</p>}
      {r.devolucion === 'pendiente' && (
        <div className="alerta alerta--aviso">
          La devolución de {clp(r.pagado_webpay)} en Mercado Pago está pendiente; se reintenta sola. Si el pago no admite
          devoluciones, puedes restituirla como crédito.{' '}
          <button className="btn btn--secundario btn--chico" disabled={ocupado} onClick={pasarACredito}>
            Restituir como crédito
          </button>
        </div>
      )}
      <div className="acciones">
        <button className="btn btn--secundario btn--chico" onClick={() => setVerMensajes(!verMensajes)}>
          {verMensajes ? 'Ocultar mensajes' : 'Ver mensajes de las partes'}
        </button>
      </div>
      {verMensajes && <Mensajes idTransaccion={r.id_transaccion} soloLectura />}

      {abierto && (
        <div className="formulario" style={{ marginTop: 12 }}>
          <label>
            Resolución (la verá el comprador)
            <textarea rows={2} maxLength={1000} value={resolucion} onChange={(e) => setResolucion(e.target.value)} />
          </label>
          <label>
            Si se acoge, restituir el cargo como
            <select value={modalidad} onChange={(e) => setModalidad(e.target.value)}>
              {r.pagado_webpay > 0 && <option value="devolucion">Devolución al medio de pago (Mercado Pago)</option>}
              <option value="credito">Crédito para la próxima reserva</option>
            </select>
          </label>
          <div className="acciones">
            <button className="btn btn--primario btn--chico" disabled={ocupado} onClick={() => resolver(true)}>
              Acoger y restituir
            </button>
            <button className="btn btn--peligro btn--chico" disabled={ocupado} onClick={() => resolver(false)}>
              Rechazar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Pestaña de reclamos del administrador (RF-24, RF-26)
export default function ReclamosAdmin({ onError, onCantidad }) {
  const [reclamos, setReclamos] = useState([]);
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.rpc('reclamos_admin');
    if (error) return onError(mensajeError(error));
    setReclamos(data);
    onCantidad?.(data.filter((r) => ['ingresado', 'en_revision'].includes(r.estado)).length);
  }, [onError, onCantidad]);

  useEffect(() => {
    // Primero se reintentan las devoluciones pendientes en Mercado Pago
    conciliarPagos().finally(cargar);
  }, [cargar]);

  return (
    <div className="lista-revision">
      {aviso && <p className="alerta alerta--ok">{aviso}</p>}
      {reclamos.length === 0 && <p className="vacio">No hay reclamos.</p>}
      {reclamos.map((r) => (
        <ReclamoFila
          key={r.id_reclamo}
          r={r}
          onError={onError}
          onResuelto={(m) => {
            setAviso(m);
            onError('');
            cargar();
          }}
        />
      ))}
    </div>
  );
}
