import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { supabase, urlFoto } from '../supabase';
import { useAuth } from '../context/AuthContext';
import { EstadoReserva } from '../components/Insignias';
import BotonMensajes from '../components/BotonMensajes';
import Reclamo from '../components/Reclamo';
import Calificar from '../components/Calificar';
import Reportar from '../components/Reportar';
import { FORMATOS, clp, fecha } from '../lib/constantes';
import { conciliarPagos, pagarReserva, verificarPago } from '../lib/pagos';
import { mensajeError } from '../lib/errores';

function Reserva({ r, c, ocupado, onPagar, onVerificar, onCancelar, onNoConcretada, onReclamar, onCalificado }) {
  const [informando, setInformando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const foto = urlFoto(r.foto);
  const mapa = r.lat != null ? `https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=17/${r.lat}/${r.lng}` : null;

  return (
    <article className="reserva-tarjeta">
      <div className="reserva-tarjeta__foto">{foto && <img src={foto} alt="" />}</div>
      <div className="reserva-tarjeta__cuerpo">
        <div className="reserva-tarjeta__cabecera">
          <strong>{r.titulo}</strong>
          <EstadoReserva estado={r.estado} />
        </div>
        <span className="tenue">
          {FORMATOS[r.formato]} · {r.peso_kg} kg · vendedor:{' '}
          {c?.id_contraparte ? <Link to={`/vendedor/${c.id_contraparte}`}>{r.nombre_vendedor}</Link> : r.nombre_vendedor} · reservado{' '}
          {fecha(r.reservada_en)}
        </span>

        <div className="desglose">
          <div>
            <span>Valor del lote (se paga al vendedor al retirar)</span>
            <span>{clp(r.monto_lote)}</span>
          </div>
          <div>
            <span>Cargo de reserva</span>
            <span>{clp(r.cargo)}</span>
          </div>
          {r.credito_aplicado > 0 && (
            <div>
              <span>Crédito aplicado</span>
              <span>− {clp(r.credito_aplicado)}</span>
            </div>
          )}
          <div className="total">
            <span>{r.estado === 'pendiente_pago' ? 'Por pagar en Mercado Pago' : 'Pagado en Mercado Pago'}</span>
            <span>{clp(r.a_pagar)}</span>
          </div>
        </div>

        {r.estado === 'pendiente_pago' && (
          <>
            <p className="alerta alerta--aviso">
              Paga el cargo antes del {fecha(r.pago_expira_en)} para mantener el lote apartado; si no, la reserva se libera.
            </p>
            <div className="acciones">
              <button className="btn btn--primario btn--chico" disabled={ocupado} onClick={() => onPagar(r)}>
                Pagar {clp(r.a_pagar)}
              </button>
              <button className="btn btn--secundario btn--chico" disabled={ocupado} onClick={() => onVerificar(r)}>
                Ya pagué, revisar
              </button>
              <button className="btn btn--texto btn--chico" disabled={ocupado} onClick={() => onCancelar(r)}>
                Cancelar reserva
              </button>
            </div>
          </>
        )}

        {r.estado === 'reservada' && (
          <>
            <div className="datos-retiro">
              <span className="tenue chico">Código de retiro: muéstralo al vendedor cuando recibas el lote</span>
              <span>
                <span className="codigo-retiro">{r.codigo_retiro}</span>
              </span>
              <span>
                <strong>Dirección:</strong> {r.direccion_retiro}{' '}
                {mapa && (
                  <a href={mapa} target="_blank" rel="noreferrer">
                    Ver en el mapa
                  </a>
                )}
              </span>
              <span>
                <strong>Horario:</strong> {r.horario_retiro}
              </span>
              {r.telefono_vendedor && (
                <span>
                  <strong>Teléfono del vendedor:</strong> <a href={`tel:${r.telefono_vendedor}`}>{r.telefono_vendedor}</a>
                </span>
              )}
            </div>
            {informando ? (
              <div className="formulario">
                <label>
                  ¿Qué pasó?
                  <textarea
                    rows={2}
                    maxLength={180}
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    placeholder="Ej: fui en el horario indicado y no había nadie"
                  />
                </label>
                <div className="acciones">
                  <button
                    className="btn btn--peligro btn--chico"
                    disabled={ocupado || motivo.trim().length < 5}
                    onClick={() => onNoConcretada(r, motivo)}
                  >
                    Informar que no se concretó
                  </button>
                  <button className="btn btn--texto btn--chico" onClick={() => setInformando(false)}>
                    Volver
                  </button>
                </div>
              </div>
            ) : (
              <div className="acciones">
                <button className="btn btn--texto btn--chico" disabled={ocupado} onClick={() => onCancelar(r)}>
                  Cancelar reserva
                </button>
                <button className="btn btn--texto btn--chico" disabled={ocupado} onClick={() => setInformando(true)}>
                  El retiro no se concretó
                </button>
              </div>
            )}
          </>
        )}

        {r.estado === 'concretada' && (
          <p className="tenue chico">
            Retirado: {fecha(r.retirada_en)}
            {r.puede_reclamar && ' · Si el lote no corresponde a lo publicado, puedes reclamar.'}
          </p>
        )}
        {r.estado === 'no_concretada' && (
          <p className="alerta alerta--error">
            {r.motivo}.{r.puede_reclamar && ' Puedes reclamar la devolución del cargo.'}
          </p>
        )}
        {['cancelada', 'expirada'].includes(r.estado) && r.motivo && <p className="tenue chico">{r.motivo}.</p>}
        <Reclamo r={r} ocupado={ocupado} onIngresar={onReclamar} />
        <Calificar c={c} contraparte={r.nombre_vendedor ?? 'el vendedor'} onListo={onCalificado} />
        <BotonMensajes r={r} />
        {c?.id_contraparte && <Reportar idUsuario={c.id_contraparte} etiqueta="Reportar al vendedor" />}
      </div>
    </article>
  );
}

export default function MisReservas() {
  const { perfil, recargarPerfil } = useAuth();
  const { state } = useLocation();
  const [reservas, setReservas] = useState([]);
  const [calif, setCalif] = useState({}); // id_transaccion → estado de la calificación (RF-08)
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(state?.error ?? '');
  const [aviso, setAviso] = useState(state?.aviso ?? '');

  const cargar = useCallback(async () => {
    const [{ data, error: err }, { data: cal }] = await Promise.all([
      supabase.rpc('mis_reservas'),
      supabase.rpc('mis_calificaciones'), // si aún no está instalado (script 11), se ignora
    ]);
    if (err) setError(mensajeError(err));
    else setReservas(data);
    setCalif(Object.fromEntries((cal ?? []).map((x) => [x.id_transaccion, x])));
    setCargando(false);
    recargarPerfil();
  }, [recargarPerfil]);

  useEffect(() => {
    // Primero se resuelven reservas vencidas y pagos pendientes; después se muestra la lista
    conciliarPagos().finally(cargar);
  }, [cargar]);

  const accion = async (fn) => {
    setError('');
    setAviso('');
    setOcupado(true);
    try {
      await fn();
    } catch (e) {
      setError(e.code ? mensajeError(e) : e.message);
    }
    setOcupado(false);
    cargar();
  };

  const pagar = (r) =>
    accion(async () => {
      const resultado = await pagarReserva(r.id_transaccion);
      if (resultado === 'pagada') setAviso('Tu pago ya estaba registrado. La reserva quedó confirmada.');
    });

  const verificar = (r) =>
    accion(async () => {
      const v = await verificarPago(r.id_transaccion);
      if (v.error) throw new Error(v.error);
      if (['confirmada', 'ya_registrado'].includes(v.resultado)) setAviso('Pago confirmado. Ya puedes ver tu código de retiro.');
      else if (v.resultado === 'rechazado') setError('El pago fue rechazado y la reserva se liberó.');
      else if (v.resultado === 'pendiente') setError('Mercado Pago no respondió. Tu reserva sigue guardada: intenta revisar de nuevo en unos minutos.');
      else setAviso('Todavía no hay un pago registrado para esta reserva.');
    });

  const cancelar = (r) => {
    const pregunta =
      r.estado === 'reservada'
        ? `¿Cancelar la reserva? El cargo de ${clp(r.cargo)} queda como crédito para tu próxima reserva.`
        : '¿Cancelar la reserva? El lote volverá a quedar disponible.';
    if (!window.confirm(pregunta)) return;
    accion(async () => {
      const { error: err } = await supabase.rpc('cancelar_reserva', { p_id_transaccion: r.id_transaccion });
      if (err) throw err;
      setAviso(r.estado === 'reservada' ? 'Reserva cancelada. El cargo quedó como crédito.' : 'Reserva cancelada.');
    });
  };

  const reclamar = (r, motivo, descripcion) =>
    accion(async () => {
      const { error: err } = await supabase.rpc('ingresar_reclamo', {
        p_id_transaccion: r.id_transaccion,
        p_motivo: motivo,
        p_descripcion: descripcion,
      });
      if (err) throw err;
      setAviso('Reclamo enviado. Te responderemos en esta misma página.');
    });

  const noConcretada = (r, motivo) =>
    accion(async () => {
      const { error: err } = await supabase.rpc('reportar_no_concretada', { p_id_transaccion: r.id_transaccion, p_motivo: motivo });
      if (err) throw err;
      setAviso('Quedó registrado que el retiro no se concretó.');
    });

  return (
    <div className="contenedor seccion">
      <div className="encabezado-seccion">
        <h1>Mis reservas</h1>
        {perfil?.saldo_credito > 0 && (
          <span className="saldo-credito">Crédito disponible: {clp(perfil.saldo_credito)}</span>
        )}
      </div>
      {error && <p className="alerta alerta--error">{error}</p>}
      {aviso && <p className="alerta alerta--ok">{aviso}</p>}
      {cargando && <p className="tenue">Cargando…</p>}
      {!cargando && reservas.length === 0 && (
        <div className="vacio">
          <p>Aún no tienes reservas.</p>
          <Link to="/mapa">Buscar lotes cerca</Link>
        </div>
      )}
      <div className="lista-reservas">
        {reservas.map((r) => (
          <Reserva
            key={r.id_transaccion}
            r={r}
            c={calif[r.id_transaccion]}
            ocupado={ocupado}
            onPagar={pagar}
            onVerificar={verificar}
            onCancelar={cancelar}
            onNoConcretada={noConcretada}
            onReclamar={reclamar}
            onCalificado={(m) => {
              setAviso(m);
              cargar();
            }}
          />
        ))}
      </div>
    </div>
  );
}
