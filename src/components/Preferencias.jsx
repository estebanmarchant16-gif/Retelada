import { usePreferencias } from '../lib/preferencias';

const NOMBRE_LETRA = { normal: 'normal', grande: 'grande', 'muy-grande': 'muy grande' };

const Sol = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);
const Luna = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
  </svg>
);

// Controles de la cabecera: tamaño de letra (A− / A+) y tema claro u oscuro
export default function Preferencias() {
  const { tema, letra, alternarTema, cambiarLetra, letraMinima, letraMaxima } = usePreferencias();
  return (
    <div className="preferencias" role="group" aria-label="Preferencias de lectura">
      <button
        type="button"
        onClick={() => cambiarLetra(-1)}
        disabled={letraMinima}
        aria-label="Achicar la letra"
        title="Achicar la letra"
      >
        A−
      </button>
      <button
        type="button"
        onClick={() => cambiarLetra(1)}
        disabled={letraMaxima}
        aria-label="Agrandar la letra"
        title="Agrandar la letra"
      >
        A+
      </button>
      <button
        type="button"
        onClick={alternarTema}
        aria-pressed={tema === 'oscuro'}
        aria-label={tema === 'oscuro' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
        title={tema === 'oscuro' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      >
        {tema === 'oscuro' ? <Sol /> : <Luna />}
      </button>
      <span className="solo-lectores" aria-live="polite">
        Letra {NOMBRE_LETRA[letra]}, tema {tema}
      </span>
    </div>
  );
}
