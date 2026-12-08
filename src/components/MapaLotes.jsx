import { useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Circle, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Link } from 'react-router-dom';
import { clp, FORMATOS } from '../lib/constantes';
import { esTextil, kmEntre, PUNTOS_RECEPCION } from '../lib/puntosRecepcion';

const ATRIBUCION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

// Los lotes son círculos; los puntos de recepción, rombos con borde. La forma
// los separa sin depender del color, que es lo que pide el CP-23 al hablar de
// diferenciación visual y lo que exige el RNF-06 en accesibilidad.
const iconoPunto = (textil) =>
  L.divIcon({
    className: 'marca-punto',
    html: `<span class="marca-punto__figura${textil ? ' marca-punto__figura--textil' : ''}"></span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    popupAnchor: [0, -10],
  });

function Recentrar({ centro }) {
  const mapa = useMap();
  useEffect(() => {
    mapa.setView([centro.lat, centro.lng]);
  }, [centro.lat, centro.lng, mapa]);
  return null;
}

// Mapa con los lotes en su ubicación PÚBLICA (desplazada 60–120 m del punto real).
// Cada lote debe traer lat y lng.
export default function MapaLotes({ lotes, centro, radioM, activo, alto = 480, puntos = false }) {
  return (
    <MapContainer center={[centro.lat, centro.lng]} zoom={14} style={{ height: alto }} className="mapa">
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution={ATRIBUCION} />
      <Recentrar centro={centro} />
      <CircleMarker
        center={[centro.lat, centro.lng]}
        radius={6}
        pathOptions={{ color: '#1f5c4f', fillColor: '#fff', fillOpacity: 1, weight: 3 }}
      />
      {radioM && (
        <Circle
          center={[centro.lat, centro.lng]}
          radius={radioM}
          pathOptions={{ color: '#1f5c4f', weight: 1, fillOpacity: 0.04, dashArray: '4 4' }}
        />
      )}
      {lotes.map((l) => (
        <CircleMarker
          key={l.id_publicacion}
          center={[l.lat, l.lng]}
          radius={activo === l.id_publicacion ? 13 : 10}
          pathOptions={{
            color: '#fff',
            weight: 2,
            fillColor: l.verificado ? '#1f5c4f' : '#c0673e',
            fillOpacity: 0.95,
          }}
        >
          <Popup>
            <strong>{l.titulo}</strong>
            <br />
            {FORMATOS[l.formato]} · {l.peso_kg} kg · {clp(l.precio_total)}
            <br />
            <Link to={`/lote/${l.id_publicacion}`}>Ver detalle</Link>
          </Popup>
        </CircleMarker>
      ))}

      {/* Capa informativa de puntos de recepción (RF-09). No son lotes: no se
          reservan ni se pagan, y por eso se dibujan con otra forma. */}
      {puntos &&
        PUNTOS_RECEPCION.map((p) => (
          <Marker key={p.id} position={[p.lat, p.lng]} icon={iconoPunto(esTextil(p))}>
            <Popup maxHeight={170} maxWidth={250} autoPanPaddingTopLeft={[56, 16]} autoPanPaddingBottomRight={[16, 16]}>
              <strong>{p.nombre}</strong>
              <br />
              <span className="tenue">{esTextil(p) ? 'Recibe textiles' : 'No recibe textiles'}</span>
              <br />
              {p.direccion}
              <br />
              {p.horario}
              <br />
              Recibe: {p.recibe.join(', ')}.
              {p.noRecibe?.length > 0 && (
                <>
                  <br />
                  No recibe: {p.noRecibe.join(', ')}.
                </>
              )}
              <br />
              <span className="tenue">{p.nota}</span>
              <br />
              <span className="tenue">A {kmEntre(centro, p).toFixed(1)} km de aquí.</span>
            </Popup>
          </Marker>
        ))}
    </MapContainer>
  );
}
