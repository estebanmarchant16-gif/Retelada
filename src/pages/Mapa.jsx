import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabase';
import MapaLotes from '../components/MapaLotes';
import TarjetaLote from '../components/TarjetaLote';
import { CALIDADES, CENTRO_PILOTO, FORMATOS, TIPOS_TEXTIL } from '../lib/constantes';

const RADIOS = [
  [1000, '1 km'],
  [3000, '3 km'],
  [5000, '5 km'],
  [10000, '10 km'],
  [0, 'Sin límite'],
];

export default function Mapa() {
  const [lotes, setLotes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [centro, setCentro] = useState(CENTRO_PILOTO);
  const [usandoGps, setUsandoGps] = useState(false);
  const [activo, setActivo] = useState(null);
  const [filtros, setFiltros] = useState({ formato: '', tipo: '', calidad: '', radio: 5000, soloVerificados: false });

  // Búsqueda geoespacial en el servidor (PostGIS): lotes vigentes dentro del radio, ordenados por distancia
  useEffect(() => {
    let vigente = true;
    setCargando(true);
    supabase
      .rpc('buscar_lotes', { p_lat: centro.lat, p_lng: centro.lng, p_radio_m: filtros.radio || null })
      .then(({ data, error: err }) => {
        if (!vigente) return;
        if (err) {
          console.error(err);
          setError('No se pudieron cargar los lotes.');
        } else {
          setError('');
          setLotes(data ?? []);
        }
        setCargando(false);
      });
    return () => {
      vigente = false;
    };
  }, [centro, filtros.radio]);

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

  const visibles = useMemo(
    () =>
      lotes.filter(
        (l) =>
          (!filtros.formato || l.formato === filtros.formato) &&
          (!filtros.tipo || l.tipo_textil === filtros.tipo) &&
          (!filtros.calidad || l.calidad === filtros.calidad) &&
          (!filtros.soloVerificados || l.verificado),
      ),
    [lotes, filtros],
  );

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

      <div className="filtros">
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
          {RADIOS.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <label className="casilla">
          <input type="checkbox" checked={filtros.soloVerificados} onChange={f('soloVerificados')} />
          Solo origen verificado
        </label>
      </div>

      {error && <p className="alerta alerta--error">{error}</p>}

      <div className="mapa-y-lista">
        <MapaLotes lotes={visibles} centro={centro} radioM={filtros.radio || null} activo={activo} />
        <div className="lista-lotes">
          {cargando && <p className="tenue">Cargando lotes…</p>}
          {!cargando && visibles.length === 0 && (
            <div className="vacio">
              <p>No hay lotes con estos filtros.</p>
              <p className="tenue">Prueba ampliando la distancia o quitando filtros.</p>
            </div>
          )}
          {visibles.map((l) => (
            <TarjetaLote key={l.id_publicacion} lote={l} activa={activo === l.id_publicacion} onHover={setActivo} />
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
