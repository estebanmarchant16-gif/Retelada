import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../supabase';
import { fecha } from '../lib/constantes';
import { mensajeError } from '../lib/errores';

// Conversación entre comprador y vendedor de una reserva pagada (RF-18, RF-22).
// soloLectura: el administrador la revisa como evidencia de un reclamo.
export default function Mensajes({ idTransaccion, puedeEscribir, soloLectura = false, onLeidos }) {
  const [mensajes, setMensajes] = useState(null);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const finRef = useRef(null);
  const cantidad = useRef(0);

  const cargar = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('mensajes_de', { p_id_transaccion: idTransaccion });
    if (err) return setError(mensajeError(err));
    setMensajes(data);
    onLeidos?.();
  }, [idTransaccion, onLeidos]);

  // Se actualiza cada 10 segundos mientras la conversación está abierta en pantalla
  useEffect(() => {
    cargar();
    const reloj = setInterval(() => document.visibilityState === 'visible' && cargar(), 10000);
    return () => clearInterval(reloj);
  }, [cargar]);

  useEffect(() => {
    if (mensajes && mensajes.length !== cantidad.current) {
      cantidad.current = mensajes.length;
      finRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [mensajes]);

  const enviar = async (e) => {
    e.preventDefault();
    if (!texto.trim()) return;
    setError('');
    setEnviando(true);
    const { error: err } = await supabase.rpc('enviar_mensaje', { p_id_transaccion: idTransaccion, p_contenido: texto });
    setEnviando(false);
    if (err) return setError(mensajeError(err));
    setTexto('');
    cargar();
  };

  return (
    <div className="chat">
      <div className="chat__lista" role="log" aria-live="polite" aria-label="Mensajes de la reserva">
        {mensajes === null && <p className="tenue chico">Cargando mensajes…</p>}
        {mensajes?.length === 0 && (
          <p className="tenue chico">
            {soloLectura ? 'Las partes no intercambiaron mensajes.' : 'Aún no hay mensajes. Coordina aquí el retiro.'}
          </p>
        )}
        {mensajes?.map((m) => (
          <div key={m.id_mensaje} className={`chat__mensaje${m.mio ? ' chat__mensaje--mio' : ''}`}>
            <span className="chat__meta">
              {m.mio ? 'Tú' : m.emisor} · {fecha(m.enviado_en)}
              {m.mio && m.leido && ' · leído'}
            </span>
            <span className="pre">{m.contenido}</span>
          </div>
        ))}
        <div ref={finRef} />
      </div>
      {error && <p className="alerta alerta--error">{error}</p>}
      {!soloLectura &&
        (puedeEscribir ? (
          <form className="chat__enviar" onSubmit={enviar}>
            <input
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={2000}
              placeholder="Escribe un mensaje…"
              aria-label="Mensaje"
            />
            <button className="btn btn--primario btn--chico" disabled={enviando || !texto.trim()}>
              Enviar
            </button>
          </form>
        ) : (
          <p className="tenue chico">La conversación está cerrada.</p>
        ))}
    </div>
  );
}
