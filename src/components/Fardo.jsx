// Ilustración del héroe: un fardo de ropa visto de costado, con capas de tela
// doblada de distintos tejidos y dos zunchos que lo amarran. Es decorativa:
// queda oculta para lectores de pantalla.
//
// Las capas se asientan una tras otra al cargar la página (ver .fardo__capa en
// styles.css). Con "reducir movimiento" aparecen ya quietas.

const CAPAS = [
  // [patrón, alto, desplazamiento horizontal]
  ['crudo', 26, 6],
  ['marinera', 30, -4],
  ['mezclilla', 34, 2],
  ['cuadros', 28, 10],
  ['rosa', 22, -8],
  ['mezclilla-clara', 30, 4],
  ['vichy', 26, -2],
  ['franela', 32, 8],
  ['mezclilla', 28, -6],
];

export default function Fardo() {
  const ancho = 300;
  let y = 30;
  const capas = CAPAS.map(([patron, alto, dx], i) => {
    const capa = { patron, alto, dx, y, i };
    y += alto - 2; // las telas se montan un poco unas sobre otras
    return capa;
  });
  const altoTotal = y + 8;

  return (
    <svg
      className="fardo"
      viewBox={`-30 0 ${ancho + 60} ${altoTotal + 40}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* Mezclilla: sarga diagonal sobre índigo */}
        <pattern id="p-mezclilla" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
          <rect width="6" height="6" fill="#2d4486" />
          <rect width="2" height="6" fill="#3b5499" />
        </pattern>
        <pattern id="p-mezclilla-clara" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
          <rect width="6" height="6" fill="#6d86c2" />
          <rect width="2" height="6" fill="#819ad1" />
        </pattern>
        {/* Marinera: rayas horizontales */}
        <pattern id="p-marinera" width="10" height="8" patternUnits="userSpaceOnUse">
          <rect width="10" height="8" fill="#f4f1ea" />
          <rect width="10" height="3" fill="#1f2c5c" />
        </pattern>
        {/* Vichy: cuadrillé rojo */}
        <pattern id="p-vichy" width="10" height="10" patternUnits="userSpaceOnUse">
          <rect width="10" height="10" fill="#f6e9ea" />
          <rect width="5" height="10" fill="#d78b97" opacity="0.75" />
          <rect width="10" height="5" fill="#d78b97" opacity="0.75" />
        </pattern>
        {/* Escocés de franela */}
        <pattern id="p-franela" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill="#8e2f3c" />
          <rect x="6" width="4" height="16" fill="#1d2a52" opacity="0.65" />
          <rect y="6" width="16" height="4" fill="#1d2a52" opacity="0.65" />
          <rect x="13" width="1" height="16" fill="#e39b2f" opacity="0.8" />
        </pattern>
        <pattern id="p-cuadros" width="12" height="12" patternUnits="userSpaceOnUse">
          <rect width="12" height="12" fill="#3c6e5e" />
          <rect width="6" height="12" fill="#2a5246" />
          <rect width="12" height="2" y="5" fill="#d9c27a" opacity="0.7" />
        </pattern>
        <pattern id="p-crudo" width="4" height="4" patternUnits="userSpaceOnUse">
          <rect width="4" height="4" fill="#ece3d0" />
          <circle cx="1" cy="1" r="0.5" fill="#cbbd9e" />
        </pattern>
        <pattern id="p-rosa" width="4" height="4" patternUnits="userSpaceOnUse">
          <rect width="4" height="4" fill="#e7a3b2" />
          <rect width="4" height="1" fill="#dc8fa0" />
        </pattern>
        {/* Sombra interna en el doblez de cada tela */}
        <linearGradient id="g-doblez" x1="0" x2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0.28" />
          <stop offset="0.08" stopColor="#000" stopOpacity="0" />
          <stop offset="0.92" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </linearGradient>
      </defs>

      {/* Sombra en el suelo */}
      <ellipse cx={ancho / 2} cy={altoTotal + 18} rx={ancho / 2 + 10} ry="12" fill="#000" opacity="0.28" />

      {capas.map(({ patron, alto, dx, y: yy, i }) => (
        <g key={i} className="fardo__capa" style={{ '--i': CAPAS.length - 1 - i }}>
          <rect x={dx} y={yy} width={ancho} height={alto} rx={alto / 2.4} fill={`url(#p-${patron})`} />
          <rect x={dx} y={yy} width={ancho} height={alto} rx={alto / 2.4} fill="url(#g-doblez)" />
          {/* Pespunte del borde: la costura que se ve en cada prenda doblada */}
          <line
            x1={dx + alto / 2}
            x2={dx + ancho - alto / 2}
            y1={yy + alto - 5}
            y2={yy + alto - 5}
            stroke="#fff"
            strokeOpacity="0.35"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        </g>
      ))}

      {/* Zunchos */}
      {[ancho * 0.24, ancho * 0.7].map((x) => (
        <g key={x} className="fardo__zuncho">
          <rect x={x} y="18" width="18" height={altoTotal - 2} rx="3" fill="#e39b2f" />
          <rect x={x} y="18" width="18" height={altoTotal - 2} rx="3" fill="url(#g-doblez)" />
          <rect x={x + 3} y="18" width="2" height={altoTotal - 2} fill="#fff" opacity="0.35" />
        </g>
      ))}
    </svg>
  );
}
