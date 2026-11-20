import { useState } from 'react';
import { supabase } from '../supabase';
import { mensajeError } from '../lib/errores';
import { fecha } from '../lib/constantes';
import { Puntaje } from './Estrellas';

const ETIQUETAS = ['', 'Muy mala', 'Mala', 'Regular', 'Buena', 'Excelente'];

// Calificación mutua de una reserva concretada (RF-08). "c" viene de mis_calificaciones().
// La nota de cada parte se publica cuando ambas calificaron o al vencer el plazo (calificación a ciegas).
export default function Calificar({ c, contraparte, onListo }) {
  const [abierto, setAbierto] = useState(false);
  const [puntaje, setPuntaje] = useState(0);
  const [comentario, setComentario] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  if (!c) return null;

  if (c.mi_puntaje) {
    return (
      <p className="tenue chico">
        Calificaste a {contraparte}: <Puntaje valor={c.mi_puntaje} />
        {!c.me_calificaron && new Date(c.plazo) > new Date() && ' · Se publica cuando la otra parte califique o al vencer el plazo.'}
      </p>
    );
  }
  if (!c.puede_calificar) return null;

  const enviar = async (e) => {
    e.preventDefault();
    if (!puntaje) return setError('Elige de 1 a 5 estrellas.');
    setEnviando(true);
    setError('');
    const { error: err } = await supabase.rpc('calificar', {
      p_id_transaccion: c.id_transaccion,
      p_puntaje: puntaje,
      p_comentario: comentario,
    });
    setEnviando(false);
    if (err) return setError(mensajeError(err));
    setAbierto(false);
    onListo?.('¡Gracias! Tu calificación quedó registrada.');
  };

  if (!abierto)
    return (
      <div className="acciones">
        <button className="btn btn--secundario btn--chico" onClick={() => setAbierto(true)}>
          Calificar a {contraparte}
        </button>
        <span className="tenue chico">Hasta el {fecha(c.plazo)}</span>
      </div>
    );

  return (
    <form className="calificar" onSubmit={enviar}>
      <fieldset>
        <legend>¿Cómo fue tu experiencia con {contraparte}?</legend>
        <div className="calificar__estrellas" role="radiogroup" aria-label="Puntaje">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={puntaje === n}
              aria-label={`${n} ${n === 1 ? 'estrella' : 'estrellas'}: ${ETIQUETAS[n]}`}
              className={n <= puntaje ? 'llena' : ''}
              onClick={() => setPuntaje(n)}
            >
              ★
            </button>
          ))}
          <span className="tenue chico">{ETIQUETAS[puntaje]}</span>
        </div>
      </fieldset>
      <label>
        Comentario (opcional)
        <textarea rows={2} maxLength={500} value={comentario} onChange={(e) => setComentario(e.target.value)} />
      </label>
      <p className="tenue chico">
        Tu calificación no se puede cambiar. La otra parte la verá cuando también califique o al vencer el plazo.
      </p>
      {error && <p className="alerta alerta--error">{error}</p>}
      <div className="acciones">
        <button className="btn btn--primario btn--chico" disabled={enviando}>
          {enviando ? 'Enviando…' : 'Enviar calificación'}
        </button>
        <button type="button" className="btn btn--texto btn--chico" onClick={() => setAbierto(false)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
