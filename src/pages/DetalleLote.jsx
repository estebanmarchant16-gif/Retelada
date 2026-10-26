import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase, urlFoto } from '../supabase';
import { useAuth } from '../context/AuthContext';
import MapaLotes from '../components/MapaLotes';
import { EstadoLote, Verificado } from '../components/Insignias';
import {
  CALIDADES,
  FORMATOS,
  ORIGENES,
  TEMPORADAS,
  TIPOS_TEXTIL,
  calcularComision,
  clp,
  estaVigente,
  fecha,
} from '../lib/constantes';

export default function DetalleLote() {
  const { id } = useParams();
  const { usuario, esComprador, esAdmin } = useAuth();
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
  const comision = calcularComision(lote.precio_total);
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
            <dd>{lote.nombre_vendedor}</dd>
            {lote.caduca_en && (
              <>
                <dt>Disponible hasta</dt>
                <dd>{fecha(lote.caduca_en)}</dd>
              </>
            )}
          </dl>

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
                <span>Comisión Retelada al reservar (8 %, mín. $500)</span>
                <strong>{clp(comision)}</strong>
              </div>
              {!usuario ? (
                <Link to="/ingresar" className="btn btn--primario btn--ancho">
                  Ingresa para reservar
                </Link>
              ) : (
                <button
                  className="btn btn--primario btn--ancho"
                  disabled
                  title="La reserva con pago se habilita en el próximo avance"
                >
                  {esComprador && estaVigente(lote) ? 'Reservar lote completo (próximamente)' : 'Reserva no disponible'}
                </button>
              )}
              <p className="tenue chico">Se reserva el lote completo. Si no se retira, puedes abrir una disputa.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
