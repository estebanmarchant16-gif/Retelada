// Reputación en estrellas: "★ 4,6 (12)". Sin calificaciones publicadas muestra "Sin calificaciones".
export function Reputacion({ promedio, cantidad, chico = false }) {
  if (!cantidad) return <span className={`reputacion reputacion--vacia ${chico ? 'chico' : ''}`}>Sin calificaciones</span>;
  const texto = Number(promedio).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <span className={`reputacion ${chico ? 'chico' : ''}`} aria-label={`${texto} de 5 estrellas, ${cantidad} calificaciones`}>
      <span aria-hidden="true">★</span> {texto} <span className="tenue">({cantidad})</span>
    </span>
  );
}

// Estrellas fijas para un puntaje entero (comentarios)
export function Puntaje({ valor }) {
  return (
    <span className="estrellas" aria-label={`${valor} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} aria-hidden="true" className={n <= valor ? 'llena' : ''}>
          ★
        </span>
      ))}
    </span>
  );
}
