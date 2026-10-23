import { MapContainer, TileLayer, CircleMarker, useMapEvents } from 'react-leaflet';

function Clics({ onElegir }) {
  useMapEvents({
    click: (e) => onElegir({ lat: e.latlng.lat, lng: e.latlng.lng }),
  });
  return null;
}

// Mapa para que el vendedor marque el punto de retiro con un clic.
export default function SelectorPunto({ centro, punto, onElegir }) {
  return (
    <MapContainer center={[centro.lat, centro.lng]} zoom={15} style={{ height: 300 }} className="mapa">
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      />
      <Clics onElegir={onElegir} />
      {punto && (
        <CircleMarker
          center={[punto.lat, punto.lng]}
          radius={9}
          pathOptions={{ color: '#fff', weight: 2, fillColor: '#c0673e', fillOpacity: 1 }}
        />
      )}
    </MapContainer>
  );
}
