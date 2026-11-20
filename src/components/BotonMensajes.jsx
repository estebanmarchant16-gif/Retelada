import { useState } from 'react';
import Mensajes from './Mensajes';

// Botón que abre la conversación de una reserva, con el contador de mensajes sin leer
export default function BotonMensajes({ r, onLeidos }) {
  const [abierto, setAbierto] = useState(false);
  if (!r.puede_escribir && !r.tiene_mensajes) return null;
  return (
    <>
      <div className="acciones">
        <button className="btn btn--secundario btn--chico" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
          {abierto ? 'Ocultar mensajes' : 'Mensajes'}
          {!abierto && r.mensajes_sin_leer > 0 && (
            <span className="contador" aria-label={`${r.mensajes_sin_leer} sin leer`}>
              {r.mensajes_sin_leer}
            </span>
          )}
        </button>
      </div>
      {abierto && <Mensajes idTransaccion={r.id_transaccion} puedeEscribir={r.puede_escribir} onLeidos={onLeidos} />}
    </>
  );
}
