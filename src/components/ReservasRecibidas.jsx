import { useCallback, useEffect, useState } from 'react';
import { supabase, urlFoto } from '../supabase';
import { EstadoReserva } from './Insignias';
import BotonMensajes from './BotonMensajes';
import Calificar from './Calificar';
import Reportar from './Reportar';
import { Reputacion } from './Estrellas';
import { ESTADOS_RECLAMO } from '../lib/constantes';
import { clp, fecha } from '../lib/constantes';
import { conciliarPagos } from '../lib/pagos';
import { mensajeError } from '../lib/errores';

function Fila({ r, onCambio }) {
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [informando, setInformando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const confirmar = async (e) => {
    e.preventDefault();
    setError('');
    setOcupado(true);
    const { data, error: err } = await supabase.rpc('confirmar_retiro', { p_id_transaccion: r.id_transaccion, p_codigo: codigo });
    setOcupado(false);
    if (err) return setError(mensajeError(err));
    if (data === 'codigo_incorrecto') return setError('El código no coincide. Pídele al comprador que lo revise en Mis reservas.');
    if (data === 'bloqueado') {
      setError('Demasiados intentos fallidos. Escríbenos para desbloquear esta entrega.');
      return onCambio();
    }
    onCambio('Entrega confirmada. El lote quedó como vendido.');
  };

  const noConcretada = async () => {
    setError('');
    setOcupado(true);
    const { error: err } = await supabase.rpc('reportar_no_concretada', { p_id_transaccion: r.id_transaccion, p_motivo: motivo });
    setOcupado(false);
    if (err) return setError(mensajeError(err));
    onCambio('Quedó registrado que la entrega no se concretó. El lote quedó pausado: puedes reactivarlo más abajo.');
  };

  return (
    <article className="reserva-tarjeta">
      <div className="reserva-tarjeta__foto">{r.foto && <img src={urlFoto(r.foto)} alt="" />}</div>
      <div className="reserva-tarjeta__cuerpo">
        <div className="reserva-tarjeta__cabecera">
          <strong>{r.titulo}</strong>
          <EstadoReserva estado={r.estado} />
        </div>
        <span className="tenue">
          {r.nombre_comprador}
          {r.cantidad_rep !== undefined && (
            <>
              {' '}
              <Reputacion promedio={r.promedio_rep} cantidad={r.cantidad_rep} chico />
            </>
          )}
          {r.plan_comprador && <span className="insignia insignia--plan">Comprador {r.plan_comprador}</span>} · {clp(r.monto_lote)} · reservado {fecha(r.reservada_en)}
        </span>

        {r.estado === 'pendiente_pago' && (
          <p className="tenue chico">El comprador está pagando el cargo de reserva. Aún no entregues el lote.</p>
        )}

        {r.estado === 'reservada' && (
          <>
            <p className="chico">
              Reserva pagada. Cobra <strong>{clp(r.monto_lote)}</strong> al entregar y pide el código de retiro al comprador.
              {r.telefono_comprador && (
                <>
                  {' '}
                  Teléfono: <a href={`tel:${r.telefono_comprador}`}>{r.telefono_comprador}</a>
                </>
              )}
            </p>
            {r.bloqueada ? (
              <p className="alerta alerta--error">Entrega bloqueada por intentos fallidos del código. Escríbenos para desbloquearla.</p>
            ) : informando ? (
              <div className="formulario">
                <label>
                  ¿Qué pasó?
                  <textarea
                    rows={2}
                    maxLength={180}
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    placeholder="Ej: el comprador no llegó en el horario acordado"
                  />
                </label>
                <div className="acciones">
                  <button className="btn btn--peligro btn--chico" disabled={ocupado || motivo.trim().length < 5} onClick={noConcretada}>
                    Informar que no se concretó
                  </button>
                  <button className="btn btn--texto btn--chico" onClick={() => setInformando(false)}>
                    Volver
                  </button>
                </div>
              </div>
            ) : (
              <form className="entrada-codigo" onSubmit={confirmar}>
                <input
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="000000"
                  aria-label="Código de retiro del comprador"
                />
                <button className="btn btn--primario btn--chico" disabled={ocupado || codigo.length !== 6}>
                  Confirmar entrega
                </button>
                <button type="button" className="btn btn--texto btn--chico" onClick={() => setInformando(true)}>
                  No se concretó
                </button>
              </form>
            )}
          </>
        )}

        {r.estado === 'concretada' && <p className="tenue chico">Entregado: {fecha(r.retirada_en)}</p>}
        {r.estado === 'no_concretada' && <p className="tenue chico">{r.motivo}.</p>}
        {r.reclamo_estado && (
          <p className="alerta alerta--aviso">
            El comprador ingresó un reclamo por esta reserva ({ESTADOS_RECLAMO[r.reclamo_estado].toLowerCase()}).
          </p>
        )}
        {error && <p className="alerta alerta--error">{error}</p>}
        <Calificar c={r.calif} contraparte={r.nombre_comprador ?? 'el comprador'} onListo={onCambio} />
        <BotonMensajes r={r} />
        {r.calif?.id_contraparte && ['reservada', 'concretada', 'no_concretada'].includes(r.estado) && (
          <Reportar idUsuario={r.calif.id_contraparte} etiqueta="Reportar al comprador" />
        )}
      </div>
    </article>
  );
}

// Reservas que recibió el vendedor: confirmar la entrega con el código del comprador
export default function ReservasRecibidas({ onCambio }) {
  const [reservas, setReservas] = useState([]);
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    // Datos complementarios: si alguno aún no está instalado en la base de datos, se ignora
    const [{ data, error }, { data: insignias }, { data: rep }, { data: cal }] = await Promise.all([
      supabase.rpc('reservas_recibidas'),
      supabase.rpc('insignias_compradores'),
      supabase.rpc('reputacion_compradores'),
      supabase.rpc('mis_calificaciones'),
    ]);
    if (error) return console.error(error);
    const plan = Object.fromEntries((insignias ?? []).map((i) => [i.id_transaccion, i.plan]));
    const reputacion = Object.fromEntries((rep ?? []).map((x) => [x.id_transaccion, x]));
    const calif = Object.fromEntries((cal ?? []).map((x) => [x.id_transaccion, x]));
    setReservas(
      data.map((r) => ({
        ...r,
        plan_comprador: plan[r.id_transaccion],
        promedio_rep: reputacion[r.id_transaccion]?.promedio,
        cantidad_rep: reputacion[r.id_transaccion]?.cantidad,
        calif: calif[r.id_transaccion],
      })),
    );
  }, []);

  useEffect(() => {
    conciliarPagos().finally(cargar);
  }, [cargar]);

  const cambio = (mensaje = '') => {
    setAviso(mensaje);
    cargar();
    onCambio?.();
  };

  if (reservas.length === 0) return null;
  const abiertas = reservas.filter((r) => ['pendiente_pago', 'reservada'].includes(r.estado));
  const cerradas = reservas.filter((r) => !['pendiente_pago', 'reservada'].includes(r.estado));

  return (
    <section>
      <h2>Reservas recibidas</h2>
      {aviso && <p className="alerta alerta--ok">{aviso}</p>}
      <div className="lista-reservas">
        {abiertas.map((r) => (
          <Fila key={r.id_transaccion} r={r} onCambio={cambio} />
        ))}
        {abiertas.length === 0 && <p className="tenue">No tienes entregas pendientes.</p>}
      </div>
      {cerradas.length > 0 && (
        <details>
          <summary className="tenue">Historial ({cerradas.length})</summary>
          <div className="lista-reservas" style={{ marginTop: 10 }}>
            {cerradas.map((r) => (
              <Fila key={r.id_transaccion} r={r} onCambio={cambio} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
