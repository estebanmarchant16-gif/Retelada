// Puntos de recepción de textiles (RF-09).
//
// Capa SOLO INFORMATIVA: no son lotes, no se reservan ni se pagan. Por eso
// viven aquí y no en la base de datos: no participan de ninguna transacción,
// no cambian de estado y no pertenecen a ningún usuario. Agregarlos como
// entidad habría cambiado el modelo de datos sin ninguna ganancia.
//
// Un hallazgo que conviene tener presente al leer esta lista: al cierre del
// proyecto NO existe ningún punto que reciba textiles en La Pintana. Los dos
// puntos limpios de la comuna reciben envases y papel, y el punto textil más
// cercano está en Recoleta, a más de 20 km. Ese vacío es parte del problema
// que la plataforma aborda, y por eso la capa lo muestra tal cual en vez de
// esconderlo.
//
// Datos verificados en diciembre de 2026 a partir de fuentes públicas
// (municipalidad, sitios de los operadores y prensa). Las coordenadas
// corresponden a la dirección publicada de cada punto. Conviene revisarlos
// antes de abrir el piloto, porque los horarios cambian.

export const PUNTOS_RECEPCION = [
  {
    id: 'triciclos-jacaranda',
    nombre: 'Punto Limpio TriCiclos',
    tipo: 'otros',
    lat: -33.5843249,
    lng: -70.6585466,
    direccion: 'Jacaranda 717, La Pintana',
    horario: 'Lunes a viernes, 08:30 a 18:00',
    recibe: ['Papel y cartón', 'Botellas plásticas', 'Latas', 'Tetra Pak'],
    noRecibe: ['Textiles'],
    nota: 'Es el punto limpio municipal más cercano, pero no recibe ropa ni telas.',
  },
  {
    id: 'diga-la-pintana',
    nombre: 'Dirección de Gestión Ambiental (DIGA)',
    tipo: 'otros',
    lat: -33.5879236,
    lng: -70.6296003,
    direccion: 'Av. Santa Rosa 13.345, esquina Lo Blanco, La Pintana',
    horario: 'Lunes a viernes, 08:30 a 17:30',
    recibe: ['Residuos vegetales', 'Reciclaje domiciliario'],
    noRecibe: ['Textiles'],
    nota: 'Oficina municipal de residuos. Aquí se consulta por los programas de reciclaje de la comuna.',
  },
  {
    id: 'ecocitex-patronato',
    nombre: 'Ecocitex Patronato',
    tipo: 'textil',
    lat: -33.4272046,
    lng: -70.6437384,
    direccion: 'Patronato 498, Recoleta',
    horario: 'Lunes a sábado, 10:00 a 18:00',
    recibe: ['Ropa en cualquier estado', 'Telas'],
    noRecibe: ['Ropa interior', 'Ropa de cama', 'Toallas', 'Cuero'],
    nota: 'Recepción con costo por kilo. Es el punto textil más cercano a La Pintana.',
  },
  {
    id: 'ecocitex-mut',
    nombre: 'Ecocitex MUT Tobalaba',
    tipo: 'textil',
    lat: -33.4176014,
    lng: -70.6002642,
    direccion: 'Av. Apoquindo 2730, piso -3, Las Condes',
    horario: 'Todos los días, 10:00 a 20:00 (no se recibe ropa entre 14:00 y 16:00)',
    recibe: ['Ropa en cualquier estado', 'Telas'],
    noRecibe: ['Ropa interior', 'Accesorios', 'Ropa de cama', 'Cuero'],
    nota: 'Recepción con costo por kilo. La ropa en buen estado se revende y la demás se convierte en hilado.',
  },
];

// Distancia en kilómetros entre dos puntos (fórmula del semiverseno). Sirve
// para decirle al vecino cuán lejos le queda el punto textil más cercano, que
// es justamente el dato que vuelve visible el problema.
export function kmEntre(a, b) {
  const R = 6371;
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const esTextil = (p) => p.tipo === 'textil';
