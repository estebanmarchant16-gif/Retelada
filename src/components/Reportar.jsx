import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabase';
import { useAuth } from '../context/AuthContext';
import { mensajeError } from '../lib/errores';

export const CATEGORIAS_REPORTE = {
  material_prohibido: 'Material prohibido o no textil',
  fotos_no_corresponden: 'Las fotos no corresponden',
  datos_falsos: 'Peso, calidad u origen falsos',
  posible_fraude: 'Posible fraude o cobro por fuera',
  trato_inadecuado: 'Trato inadecuado',
  otro: 'Otro motivo',
};

// Reportar una publicación (idPublicacion) o un usuario (idUsuario) (RF-14)
export default function Reportar({ idPublicacion = null, idUsuario = null, etiqueta = 'Reportar' }) {
  const { usuario, perfil } = useAuth();
  const [abierto, setAbierto] = useState(false);
  const [categoria, setCategoria] = useState('');
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [listo, setListo] = useState('');

  if (perfil?.rol === 'admin') return null;
  if (listo) return <p className="alerta alerta--ok chico">{listo}</p>;
  if (!abierto)
    return (
      <button className="btn btn--texto btn--chico reportar__boton" onClick={() => setAbierto(true)}>
        ⚑ {etiqueta}
      </button>
    );
  if (!usuario)
    return (
      <p className="tenue chico">
        <Link to="/ingresar">Ingresa</Link> para enviar un reporte.
      </p>
    );

  const enviar = async (e) => {
    e.preventDefault();
    if (!categoria) return setError('Elige una categoría.');
    setEnviando(true);
    setError('');
    const { data, error: err } = await supabase.rpc('reportar', {
      p_id_publicacion: idPublicacion,
      p_id_usuario: idUsuario,
      p_categoria: categoria,
      p_motivo: motivo,
    });
    setEnviando(false);
    if (err) return setError(mensajeError(err));
    setListo(
      data === 'lote_a_revision'
        ? 'Gracias. Con tu reporte este lote salió del mapa hasta que el equipo lo revise.'
        : 'Gracias. El equipo de Retelada revisará tu reporte.',
    );
  };

  return (
    <form className="reportar panel" onSubmit={enviar}>
      <strong>{etiqueta}</strong>
      <label>
        Categoría
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} required>
          <option value="">Elige una opción</option>
          {Object.entries(CATEGORIAS_REPORTE).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label>
        Cuéntanos qué pasó
        <textarea rows={3} minLength={10} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} required />
      </label>
      <p className="tenue chico">El reporte es confidencial: la otra persona no sabe quién lo envió.</p>
      {error && <p className="alerta alerta--error">{error}</p>}
      <div className="acciones">
        <button className="btn btn--peligro btn--chico" disabled={enviando}>
          {enviando ? 'Enviando…' : 'Enviar reporte'}
        </button>
        <button type="button" className="btn btn--texto btn--chico" onClick={() => setAbierto(false)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
