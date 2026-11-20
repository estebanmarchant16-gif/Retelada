import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase, urlFoto } from '../supabase';
import { useAuth } from '../context/AuthContext';
import MapaLotes from '../components/MapaLotes';
import Reportar from '../components/Reportar';
import { Reputacion } from '../components/Estrellas';
import { EstadoLote, Verificado } from '../components/Insignias';
import { pagarReserva } from '../lib/pagos';
import { mensajeError } from '../lib/errores';
import {
  CALIDADES,
  FORMATOS,
  ORIGENES,
  TEMPORADAS,
  TIPOS_TEXTIL,
  calcularCargo,
  clp,
  estaVigente,
  fecha,
} from '../lib/constantes';

export default function DetalleLote() {
  const { id } = useParams();
  const { usuario, perfil, plan, esComprador, esVendedor, esAdmin, recargarPerfil } = useAuth();
  const navegar = useNavigate();
  const [reservando, setReservando] = useState('');
  const [errorReserva, setErrorReserva] = useState('');
  const [lote, setLote] = useState(null);
  const [retiro, setRetiro] = useState(null);
  const [estado, setEstado] = useState('cargando'); // cargando | ok | no_existe
  const [fotoActiva, setFotoActiva] = useState(0);

  useEffect(() => {
    let vivo = true;
    (async () => {
      // v_lote respeta RLS: un lote no publicado solo lo ven su vendedor y el admin
      const { data, error } = await supabase.from('v_lote').select('*').eq('id_publicacion', id).maybeSingle();
      if (!vivo) return;
      if (error || !data) return setEstado('no_existe');
      setLote(data);
      setEstado('ok');
      // Dirección exacta: solo el vendedor y el admin (luego también el comprador con reserva pagada)
      if (usuario && (data.id_vendedor === usuario.id || esAdmin)) {
        const { data: priv } = await supabase
          .from('publicacion_retiro')
          .select('direccion_retiro')
          .eq('id_publicacion', id)
          .maybeSingle();
        if (vivo && priv) setRetiro(priv);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [id, usuario, esAdmin]);

  if (estado === 'cargando') return <div className="contenedor cargando">Cargando…</div>;
  if (estado === 'no_existe')
    return (
      <div className="contenedor seccion">
        <h1>Lote no disponible</h1>
        <p>
          Puede que ya se haya reservado o que no exista. <Link to="/mapa">Volver al mapa</Link>
        </p>
      </div>
    );

  const esDueno = usuario?.id === lote.id_vendedor;
  const cargo = calcularCargo(lote.precio_total);
  const credito = esComprador ? Math.min(perfil?.saldo_credito ?? 0, cargo) : 0;
  const aPagar = cargo - credito;
  const disponible = estaVigente(lote);
  // Acceso anticipado: un lote recién publicado se reserva antes con los planes superiores
  // (la base de datos lo valida; aquí solo se avisa y se deshabilita el botón)
  const desdeMs =
    plan?.espera_nuevos_h > 0 && lote.publicada_en ? Date.parse(lote.publicada_en) + plan.espera_nuevos_h * 3600000 : 0;
  const esperaPlan = esComprador && desdeMs > Date.now();

  const reservar = async () => {
    setErrorReserva('');
    setReservando('Reservando el lote…');
    const { data, error } = await supabase.rpc('reservar_lote', { p_id_publicacion: lote.id_publicacion });
    if (error) {
      setReservando('');
      return setErrorReserva(mensajeError(error));
    }
    const reserva = data[0];
    recargarPerfil();
    if (reserva.estado === 'reservada') {
      // El crédito cubrió todo el cargo: no hay nada que pagar
      return navegar('/mis-reservas', { state: { aviso: 'Reserva lista: tu crédito cubrió el cargo.' } });
    }
    try {
      setReservando('Abriendo Mercado Pago…');
      const r = await pagarReserva(reserva.id_transaccion);
      if (r === 'pagada') navegar('/mis-reservas');
    } catch (e) {
      // La reserva ya existe: el pago se puede reintentar desde Mis reservas
      navegar('/mis-reservas', { state: { error: e.message } });
    }
  };
  const punto = { lat: lote.lat, lng: lote.lng };
  const fotos = (lote.fotos ?? []).map(urlFoto);

  return (
    <div className="contenedor seccion">
      <p>
        <Link to="/mapa">← Volver al mapa</Link>
      </p>
      <div className="detalle">
        <div>
          <div className="galeria">
            {fotos.length ? (
              <img src={fotos[fotoActiva]} alt={`Foto ${fotoActiva + 1} del lote`} />
            ) : (
              <div className="galeria__vacia">Sin fotos</div>
            )}
          </div>
          {fotos.length > 1 && (
            <div className="miniaturas">
              {fotos.map((url, i) => (
                <button key={url} className={i === fotoActiva ? 'activa' : ''} onClick={() => setFotoActiva(i)}>
                  <img src={url} alt="" />
                </button>
              ))}
            </div>
          )}
          <h2>Descripción</h2>
          <p className="pre">{lote.descripcion}</p>
          <h2>Ubicación aproximada</h2>
          <MapaLotes lotes={[lote]} centro={punto} alto={260} />
          {!esDueno && !esAdmin && <Reportar idPublicacion={lote.id_publicacion} etiqueta="Reportar esta publicación" />}
        </div>

        <aside className="panel detalle__lateral">
          <div className="fila-insignias">
            {(esDueno || esAdmin) && <EstadoLote estado={lote.estado} />}
            <Verificado si={lote.verificado} />
          </div>
          <h1 className="detalle__titulo">{lote.titulo}</h1>
          <p className="precio">{clp(lote.precio_total)}</p>
          <p className="tenue">
            {lote.peso_kg} kg · {clp(lote.precio_kg)} por kg
          </p>

          <dl className="ficha">
            <dt>Formato</dt>
            <dd>{FORMATOS[lote.formato]}</dd>
            <dt>Tipo</dt>
            <dd>{TIPOS_TEXTIL[lote.tipo_textil]}</dd>
            <dt>Calidad</dt>
            <dd>{CALIDADES[lote.calidad]}</dd>
            {lote.tallas?.length > 0 && (
              <>
                <dt>Tallas</dt>
                <dd>{lote.tallas.join(', ')}</dd>
              </>
            )}
            {lote.temporada && (
              <>
                <dt>Temporada</dt>
                <dd>{TEMPORADAS[lote.temporada]}</dd>
              </>
            )}
            {lote.marca_predominante && (
              <>
                <dt>Marca predominante</dt>
                <dd>{lote.marca_predominante}</dd>
              </>
            )}
            <dt>Origen</dt>
            <dd>{ORIGENES[lote.origen]}</dd>
            <dt>Horario de retiro</dt>
            <dd>{lote.horario_retiro}</dd>
            <dt>Vendedor</dt>
            <dd>
              <Link to={`/vendedor/${lote.id_vendedor}`}>{lote.nombre_vendedor}</Link>{' '}
              {lote.calificaciones_vendedor !== undefined && (
                <Reputacion promedio={lote.reputacion_vendedor} cantidad={lote.calificaciones_vendedor} chico />
              )}
            </dd>
            {lote.caduca_en && (
              <>
                <dt>Disponible hasta</dt>
                <dd>{fecha(lote.caduca_en)}</dd>
              </>
            )}
          </dl>

          {!lote.precio_sugerido_kg && !esDueno && !esVendedor && !esAdmin && plan && !plan.ve_precio_referencia && (
            <p className="chico tenue">
              ¿Está bien el precio? Con los planes Plus y Premium ves el precio de referencia de mercado de cada lote.{' '}
              <Link to="/planes">Ver planes</Link>
            </p>
          )}
          {lote.precio_sugerido_kg && (
            <p className="chico tenue">
              Referencia de mercado para un lote así: {clp(lote.rango_sugerido_min)} – {clp(lote.rango_sugerido_max)} por
              kg (sugerido {clp(lote.precio_sugerido_kg)}/kg).{' '}
              {lote.precio_kg < lote.rango_sugerido_min
                ? 'Este lote está bajo el rango.'
                : lote.precio_kg > lote.rango_sugerido_max
                  ? 'Este lote está sobre el rango.'
                  : 'Este lote está dentro del rango.'}
            </p>
          )}

          {retiro && (
            <div className="alerta alerta--info">
              <strong>Punto de retiro (solo lo ves tú):</strong>
              <br />
              {retiro.direccion_retiro}
            </div>
          )}
          {esDueno && lote.estado === 'rechazada' && (
            <div className="alerta alerta--error">Rechazado: {lote.motivo_rechazo}</div>
          )}

          {!esDueno && (
            <div className="reserva">
              <div className="reserva__fila">
                <span>Valor del lote (pagas al vendedor al retirar)</span>
                <span>{clp(lote.precio_total)}</span>
              </div>
              <div className="reserva__fila">
                <span>Cargo de reserva (lo pagas al reservar)</span>
                <strong>{clp(cargo)}</strong>
              </div>
              {credito > 0 && (
                <div className="reserva__fila">
                  <span>Tu crédito disponible</span>
                  <span className="saldo-credito">− {clp(credito)}</span>
                </div>
              )}
              <p className="tenue chico">Se devuelve si el lote no corresponde a lo publicado.</p>
              {errorReserva && <p className="alerta alerta--error">{errorReserva}</p>}
              {esperaPlan && disponible && (
                <p className="alerta alerta--info">
                  Lote nuevo: con tu plan {plan.nombre} podrás reservarlo desde el {fecha(new Date(desdeMs).toISOString())}.{' '}
                  <Link to="/planes">Con Premium, de inmediato.</Link>
                </p>
              )}
              {!usuario ? (
                <Link to="/ingresar" state={{ desde: `/lote/${lote.id_publicacion}` }} className="btn btn--primario btn--ancho">
                  Ingresa para reservar
                </Link>
              ) : esComprador && disponible ? (
                <button className="btn btn--primario btn--ancho" onClick={reservar} disabled={Boolean(reservando) || esperaPlan}>
                  {reservando || (aPagar > 0 ? `Reservar y pagar ${clp(aPagar)}` : 'Reservar con mi crédito')}
                </button>
              ) : (
                <button className="btn btn--primario btn--ancho" disabled>
                  {disponible ? 'Solo las cuentas de comprador pueden reservar' : 'Lote no disponible'}
                </button>
              )}
              <p className="tenue chico">
                Se reserva el lote completo. {aPagar > 0 && 'El cargo se paga en Mercado Pago (tarjeta o saldo). '}Al pagar recibes la
                dirección exacta y tu código de retiro. El valor del lote se paga directo al vendedor.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
