import { useState } from 'react';
import { supabase } from '../supabase';
import { useAuth } from '../context/AuthContext';
import { TALLAS, TIPOS_TEXTIL } from '../lib/constantes';
import { mensajeError } from '../lib/errores';

// Perfil declarado del comprador: es la base del recomendador (núcleo 3).
// Al guardarlo, la base de datos recalcula su vector de perfil y cambia el orden de los lotes.
export default function PreferenciasBusqueda({ onGuardado, comoSeccion = false }) {
  const { usuario, perfil, recargarPerfil } = useAuth();
  const inicial = perfil?.preferencias ?? {};
  const [tipos, setTipos] = useState(Array.isArray(inicial.tipos_textil) ? inicial.tipos_textil : []);
  const [tallas, setTallas] = useState(Array.isArray(inicial.tallas) ? inicial.tallas : []);
  const [precioMax, setPrecioMax] = useState(inicial.precio_kg_max ?? '');
  const [estado, setEstado] = useState('');
  const [error, setError] = useState('');

  const alternar = (lista, fijar, valor) =>
    fijar(lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor]);

  const guardar = async (e) => {
    e.preventDefault();
    setError('');
    setEstado('Guardando…');
    const { error: err } = await supabase
      .from('usuario')
      .update({ preferencias: { tipos_textil: tipos, tallas, precio_kg_max: precioMax ? Number(precioMax) : null } })
      .eq('id_usuario', usuario.id);
    if (err) {
      setEstado('');
      return setError(mensajeError(err));
    }
    await recargarPerfil();
    setEstado('Guardado. Los lotes se reordenaron según tus preferencias.');
    onGuardado?.();
  };

  const vacio = tipos.length === 0 && tallas.length === 0;
  const formulario = (
      <form className="formulario" onSubmit={guardar}>
        <div>
          <span className="tenue chico">Tipo de textil</span>
          <div className="chips">
            {Object.entries(TIPOS_TEXTIL).map(([v, t]) => (
              <button
                type="button"
                key={v}
                aria-pressed={tipos.includes(v)}
                className={`chip${tipos.includes(v) ? ' chip--activo' : ''}`}
                onClick={() => alternar(tipos, setTipos, v)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="tenue chico">Tallas</span>
          <div className="chips">
            {TALLAS.map((t) => (
              <button
                type="button"
                key={t}
                aria-pressed={tallas.includes(t)}
                className={`chip${tallas.includes(t) ? ' chip--activo' : ''}`}
                onClick={() => alternar(tallas, setTallas, t)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <label style={{ maxWidth: '16rem' }}>
          Precio máximo por kg (opcional)
          <input type="number" min="100" step="50" value={precioMax} onChange={(e) => setPrecioMax(e.target.value)} />
        </label>
        {error && <p className="alerta alerta--error">{error}</p>}
        <div className="acciones">
          <button className="btn btn--primario btn--chico" disabled={estado === 'Guardando…'}>
            Guardar preferencias
          </button>
          {estado && estado !== 'Guardando…' && <span className="tenue chico">{estado}</span>}
        </div>
        <p className="tenue chico">
          Las preferencias solo cambian el orden: siempre ves todos los lotes y puedes usar los filtros. También
          aprendemos de los lotes que reservas.
        </p>
      </form>
  );

  // En Mi cuenta va abierto como una sección más; en el mapa, plegado.
  if (comoSeccion) return formulario;
  return (
    <details className="preferencias-busqueda">
      <summary>
        {vacio ? 'Cuéntanos qué buscas y te mostramos primero lo que más te sirve' : 'Mis preferencias de búsqueda'}
      </summary>
      {formulario}
    </details>
  );
}
