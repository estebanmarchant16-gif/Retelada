import { useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Circle, Popup, useMap } from 'react-leaflet';
import { Link } from 'react-router-dom';
import { clp, FORMATOS } from '../lib/constantes';

const ATRIBUCION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

function Recentrar({ centro }) {
  const mapa = useMap();
  useEffect(() => {
    mapa.setView([centro.lat, centro.lng]);
  }, [centro.lat, centro.lng, mapa]);
  return null;
}

// Mapa con los lotes en su ubicación PÚBLICA (desplazada 60–120 m del punto real).
// Cada lote debe traer lat y lng.
export default function MapaLotes({ lotes, centro, radioM, activo, alto = 480 }) {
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
    </MapContainer>
  );
}
