import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabase';
import MapaLotes from '../components/MapaLotes';
import TarjetaLote from '../components/TarjetaLote';
import PreferenciasBusqueda from '../components/PreferenciasBusqueda';
import EspacioAnuncio from '../components/EspacioAnuncio';
import { useAuth } from '../context/AuthContext';
import { CALIDADES, CENTRO_PILOTO, FORMATOS, TIPOS_TEXTIL } from '../lib/constantes';
import { km } from '../lib/planes';

const RADIOS = [
  [1000, '1 km'],
  [3000, '3 km'],
  [5000, '5 km'],
  [10000, '10 km'],
  [0, 'Sin límite'],
];

export default function Mapa() {
  const { usuario, esComprador, esAdmin, plan } = useAuth();
  // Radio máximo del plan (el servidor lo aplica igual; aquí solo se muestra)
  const radioMax = esAdmin ? null : plan?.radio_max_m ?? null;
  const [orden, setOrden] = useState('afinidad'); // afinidad | distancia
  const [version, setVersion] = useState(0); // cambia al guardar preferencias: vuelve a pedir los lotes
  const [lotes, setLotes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [centro, setCentro] = useState(CENTRO_PILOTO);
  const [usandoGps, setUsandoGps] = useState(false);
  const [activo, setActivo] = useState(null);
  const [filtros, setFiltros] = useState({ formato: '', tipo: '', calidad: '', radio: 5000, soloVerificados: false });
  // Capa informativa de puntos de recepción (RF-09). Apagada por defecto: el
  // contenido principal del mapa son los lotes.
  const [verPuntos, setVerPuntos] = useState(false);

  // Búsqueda geoespacial en el servidor (PostGIS): todos los lotes vigentes dentro del radio.
  // Para un comprador con perfil, cada lote trae además su afinidad (recomendador, núcleo 3).
  useEffect(() => {
    let vigente = true;
    setCargando(true);
    (async () => {
      const parametros = { p_lat: centro.lat, p_lng: centro.lng, p_radio_m: filtros.radio || null };
      let { data, error: err } = await supabase.rpc('buscar_lotes_recomendados', parametros);
      if (err) {
        // Si el recomendador aún no está instalado en la base de datos, se usa la búsqueda por distancia
        ({ data, error: err } = await supabase.rpc('buscar_lotes', parametros));
      }
      if (!vigente) return;
      if (err) {
        console.error(err);
        setError('No se pudieron cargar los lotes.');
      } else {
        setError('');
        setLotes(data ?? []);
      }
      setCargando(false);
    })();
    return () => {
      vigente = false;
    };
  }, [centro, filtros.radio, usuario?.id, version]);

  const usarMiUbicacion = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCentro({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setUsandoGps(true);
      },
      () => setError('No pudimos obtener tu ubicación. Usamos el centro de La Pintana.'),
    );
  };

  // RN-11: la recomendación solo ordena. Los filtros manuales se aplican igual sobre todos los lotes.
  const hayAfinidad = lotes.some((l) => l.afinidad != null);
  const visibles = useMemo(() => {
    const filtrados = lotes.filter(
      (l) =>
        (!filtros.formato || l.formato === filtros.formato) &&
        (!filtros.tipo || l.tipo_textil === filtros.tipo) &&
        (!filtros.calidad || l.calidad === filtros.calidad) &&
        (!filtros.soloVerificados || l.verificado),
    );
    const porAfinidad = hayAfinidad && orden === 'afinidad';
    return filtrados.sort((a, b) =>
      porAfinidad ? (b.afinidad ?? 0) - (a.afinidad ?? 0) || a.distancia_m - b.distancia_m : a.distancia_m - b.distancia_m,
    );
  }, [lotes, filtros, orden, hayAfinidad]);

  const f = (campo) => (e) =>
    setFiltros({ ...filtros, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <div className="contenedor seccion">
      <div className="encabezado-seccion">
        <h1>Lotes cerca</h1>
        <button className="btn btn--secundario btn--chico" onClick={usarMiUbicacion}>
          {usandoGps ? 'Ubicación actualizada' : 'Usar mi ubicación'}
        </button>
      </div>

      {esComprador && <PreferenciasBusqueda onGuardado={() => setVersion((v) => v + 1)} />}

      <div className="filtros">
        {hayAfinidad && (
          <select value={orden} onChange={(e) => setOrden(e.target.value)} aria-label="Orden">
            <option value="afinidad">Orden: recomendados para ti</option>
            <option value="distancia">Orden: más cercanos</option>
          </select>
        )}
        <select value={filtros.formato} onChange={f('formato')} aria-label="Formato">
          <option value="">Todos los formatos</option>
          {Object.entries(FORMATOS).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <select value={filtros.tipo} onChange={f('tipo')} aria-label="Tipo">
          <option value="">Todos los tipos</option>
          {Object.entries(TIPOS_TEXTIL).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <select value={filtros.calidad} onChange={f('calidad')} aria-label="Calidad">
          <option value="">Toda calidad</option>
          {Object.entries(CALIDADES).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={filtros.radio}
          onChange={(e) => setFiltros({ ...filtros, radio: Number(e.target.value) })}
          aria-label="Distancia"
        >
          {RADIOS.map(([v, t]) => {
            const fuera = radioMax != null && v > radioMax;
            return (
              <option key={v} value={v} disabled={fuera}>
                {v === 0 && radioMax != null ? `Máximo de tu plan (${km(radioMax)})` : fuera ? `${t} (mejora tu plan)` : t}
              </option>
            );
          })}
        </select>
        <label className="casilla">
          <input type="checkbox" checked={filtros.soloVerificados} onChange={f('soloVerificados')} />
          Solo origen verificado
        </label>
        <label className="casilla">
          <input type="checkbox" checked={verPuntos} onChange={(e) => setVerPuntos(e.target.checked)} />
          Puntos de recepción
        </label>
      </div>

      {!esAdmin && plan && plan.codigo !== 'premium' && (
        <p className="tenue aviso-plan">
          Con el plan {plan.nombre} buscas hasta {km(plan.radio_max_m)}
          {plan.espera_nuevos_h > 0 && ` y ves los lotes nuevos ${plan.espera_nuevos_h} h después de publicados`}.{' '}
          {!usuario || esComprador ? <Link to="/planes">Ver planes</Link> : null}
        </p>
      )}
      {verPuntos && (
        <p className="tenue aviso-plan">
          Los rombos son puntos de recepción, no lotes en venta: no se reservan ni se pagan. Hoy ninguno de los puntos
          de La Pintana recibe textiles; el más cercano que sí los recibe está en Recoleta.
        </p>
      )}
      {error && <p className="alerta alerta--error">{error}</p>}

      <div className="mapa-y-lista">
        <MapaLotes
          lotes={visibles}
          centro={centro}
          radioM={filtros.radio || radioMax}
          activo={activo}
          puntos={verPuntos}
        />
        <div className="lista-lotes">
          {cargando && <p className="tenue">Cargando lotes…</p>}
          {!cargando && visibles.length === 0 && (
            <div className="vacio">
              <p>No hay lotes con estos filtros.</p>
              <p className="tenue">Prueba ampliando la distancia o quitando filtros.</p>
            </div>
          )}
          {visibles.map((l, i) => (
            // Fragmento y no <div>: la lista es flex con gap, y un nodo
            // envolvente le quitaría el espaciado a lo que lleva dentro.
            <Fragment key={l.id_publicacion}>
              <TarjetaLote lote={l} activa={activo === l.id_publicacion} onHover={setActivo} />
              {/* RF-06: el espacio va DESPUÉS del tercer lote, no entre los
                  primeros ni mezclado con los resultados. Quien busca ve
                  primero lo que vino a buscar. Con menos de tres lotes va al
                  final: el inventario del día no debe hacer desaparecer el
                  espacio publicitario. */}
              {i === Math.min(2, visibles.length - 1) && (
                <EspacioAnuncio tipo={filtros.tipo ? TIPOS_TEXTIL[filtros.tipo] : null} />
              )}
            </Fragment>
          ))}
        </div>
      </div>
      <p className="tenue nota">
        Los puntos del mapa están desplazados unos 100 m para proteger al vendedor. La dirección exacta se entrega al
        reservar.
      </p>
    </div>
  );
}
