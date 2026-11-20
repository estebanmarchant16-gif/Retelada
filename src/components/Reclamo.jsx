import { useState } from 'react';
import { MOTIVOS_RECLAMO, ESTADOS_RECLAMO, fecha } from '../lib/constantes';

// Reclamo del comprador sobre una reserva retirada o no concretada (RF-23)
export default function Reclamo({ r, ocupado, onIngresar }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState(r.estado === 'no_concretada' ? 'no_entregado' : 'contenido_no_coincide');
  const [descripcion, setDescripcion] = useState('');

  if (r.reclamo_estado) {
    const acogido = r.reclamo_estado === 'acogido';
    return (
      <div className={`alerta ${acogido ? 'alerta--ok' : r.reclamo_estado === 'rechazado' ? 'alerta--error' : 'alerta--aviso'}`}>
        <strong>Reclamo: {ESTADOS_RECLAMO[r.reclamo_estado]}.</strong>{' '}
        {acogido &&
          (r.reclamo_modalidad === 'devolucion'
            ? 'El cargo se devuelve a tu medio de pago en Mercado Pago. '
            : 'El cargo quedó como crédito para tu próxima reserva. ')}
        {r.reclamo_resolucion ?? 'Lo estamos revisando; te responderemos aquí.'}
      </div>
    );
  }
  if (!r.puede_reclamar) return null;

  if (!abierto) {
    return (
      <div className="acciones">
        <button className="btn btn--secundario btn--chico" onClick={() => setAbierto(true)}>
          Reclamar la devolución del cargo
        </button>
        <span className="tenue chico">Plazo: {fecha(r.fecha_limite_reclamo)}</span>
      </div>
    );
  }
  return (
    <form
      className="formulario"
      onSubmit={(e) => {
        e.preventDefault();
        onIngresar(r, motivo, descripcion);
      }}
    >
      <label>
        Motivo
        <select value={motivo} onChange={(e) => setMotivo(e.target.value)}>
          {Object.entries(MOTIVOS_RECLAMO).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label>
        Cuéntanos qué pasó
        <textarea
          rows={3}
          maxLength={2000}
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          placeholder="Ej: el fardo pesaba 28 kg y la publicación decía 45 kg"
        />
      </label>
      <div className="acciones">
        <button className="btn btn--primario btn--chico" disabled={ocupado || descripcion.trim().length < 10}>
          Enviar reclamo
        </button>
        <button type="button" className="btn btn--texto btn--chico" onClick={() => setAbierto(false)}>
          Volver
        </button>
      </div>
    </form>
  );
}
