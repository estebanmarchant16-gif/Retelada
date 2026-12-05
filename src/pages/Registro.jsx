import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../supabase';
import { TALLAS, TERMINOS_VERSION, TIPOS_ACTOR, TIPOS_TEXTIL } from '../lib/constantes';
import { mensajeError } from '../lib/errores';
import CampoClave from '../components/CampoClave';
import Captcha, { captchaActivo } from '../components/Captcha';

export default function Registro() {
  const [rol, setRol] = useState('comprador');
  const [datos, setDatos] = useState({ nombre: '', email: '', clave: '', telefono: '', tipo_actor: 'taller' });
  // Perfil declarado del comprador: resuelve el arranque en frío del recomendador (núcleo 3)
  const [prefs, setPrefs] = useState({ tipos_textil: [], tallas: [], precio_kg_max: '' });
  const [acepta, setAcepta] = useState(false);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [captcha, setCaptcha] = useState(null);
  const refCaptcha = useRef(null);
  const navegar = useNavigate();

  const cambiar = (campo) => (e) => setDatos({ ...datos, [campo]: e.target.value });
  const alternar = (campo, valor) =>
    setPrefs((p) => ({
      ...p,
      [campo]: p[campo].includes(valor) ? p[campo].filter((v) => v !== valor) : [...p[campo], valor],
    }));

  const elegirRol = (nuevo) => {
    setRol(nuevo);
    setDatos((d) => ({ ...d, tipo_actor: TIPOS_ACTOR[nuevo][0][0] }));
  };

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    if (datos.clave.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.');
    if (!acepta) return setError('Debes aceptar los términos y condiciones.');
    if (captchaActivo && !captcha) return setError('Espera a que termine la verificación de seguridad.');
    setEnviando(true);
    // El perfil (tabla usuario) lo crea un trigger en la base de datos a partir de estos datos
    const { data, error: err } = await supabase.auth.signUp({
      email: datos.email.trim(),
      password: datos.clave,
      options: {
        captchaToken: captcha ?? undefined,
        emailRedirectTo: `${window.location.origin}/ingresar`,
        data: {
          rol,
          tipo_actor: datos.tipo_actor,
          nombre: datos.nombre.trim(),
          telefono: datos.telefono.trim(),
          terminos_version: TERMINOS_VERSION,
          preferencias:
            rol === 'comprador'
              ? {
                  tipos_textil: prefs.tipos_textil,
                  tallas: prefs.tallas,
                  precio_kg_max: prefs.precio_kg_max ? Number(prefs.precio_kg_max) : null,
                }
              : undefined,
        },
      },
    });
    setEnviando(false);
    // El token del captcha es de un solo uso: sin reiniciar, el reintento falla
    refCaptcha.current?.reiniciar();
    if (err) return setError(mensajeError(err));
    if (!data.session) {
      // El proyecto exige confirmar el correo antes de ingresar
      setConfirmar(true);
      return;
    }
    navegar(rol === 'vendedor' ? '/mi-tienda' : '/mapa', { replace: true });
  };

  if (confirmar) {
    return (
      <div className="contenedor seccion formulario-angosto">
        <h1>Revisa tu correo</h1>
        <p>
          Te enviamos un enlace a <strong>{datos.email}</strong> para confirmar tu cuenta. Después podrás{' '}
          <Link to="/ingresar">ingresar</Link>.
        </p>
      </div>
    );
  }

  return (
    <div className="contenedor seccion formulario-angosto">
      <h1>Crear cuenta</h1>
      <div className="selector-rol" role="radiogroup" aria-label="¿Qué quieres hacer?">
        <button
          type="button"
          role="radio"
          aria-checked={rol === 'comprador'}
          className={rol === 'comprador' ? 'activo' : ''}
          onClick={() => elegirRol('comprador')}
        >
          <strong>Quiero comprar</strong>
          <span>Busco fardos y lotes cerca</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={rol === 'vendedor'}
          className={rol === 'vendedor' ? 'activo' : ''}
          onClick={() => elegirRol('vendedor')}
        >
          <strong>Quiero vender</strong>
          <span>Tengo ropa o tela por lote</span>
        </button>
      </div>

      <form onSubmit={enviar} className="formulario">
        <label>
          Nombre o razón social
          <input value={datos.nombre} onChange={cambiar('nombre')} required maxLength={120} autoComplete="name" />
        </label>
        <label>
          Soy
          <select value={datos.tipo_actor} onChange={cambiar('tipo_actor')}>
            {TIPOS_ACTOR[rol].map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Correo
          <input type="email" value={datos.email} onChange={cambiar('email')} required autoComplete="email" />
        </label>
        <label>
          Teléfono (opcional)
          <input type="tel" value={datos.telefono} onChange={cambiar('telefono')} maxLength={20} placeholder="+56 9 …" />
        </label>
        <label>
          Contraseña (mínimo 8 caracteres)
          <CampoClave
            value={datos.clave}
            onChange={cambiar('clave')}
            required
            minLength={8}
            autoComplete="new-password"
          />
        </label>

        {rol === 'comprador' && (
          <fieldset className="grupo">
            <legend>¿Qué buscas? (te mostraremos primero lo que calce)</legend>
            <div className="chips">
              {Object.entries(TIPOS_TEXTIL).map(([v, t]) => (
                <button
                  type="button"
                  key={v}
                  className={`chip${prefs.tipos_textil.includes(v) ? ' chip--activo' : ''}`}
                  onClick={() => alternar('tipos_textil', v)}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="chips">
              {TALLAS.map((t) => (
                <button
                  type="button"
                  key={t}
                  className={`chip${prefs.tallas.includes(t) ? ' chip--activo' : ''}`}
                  onClick={() => alternar('tallas', t)}
                >
                  {t}
                </button>
              ))}
            </div>
            <label>
              Precio máximo por kg (opcional)
              <input
                type="number"
                min="100"
                step="50"
                value={prefs.precio_kg_max}
                onChange={(e) => setPrefs({ ...prefs, precio_kg_max: e.target.value })}
              />
            </label>
          </fieldset>
        )}

        <label className="casilla casilla--texto">
          <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
          {/* Un solo bloque de texto: dentro de un label flex, cada trozo suelto sería una columna */}
          <span>
            Acepto los{' '}
            <Link to="/terminos" target="_blank" rel="noopener">
              términos y condiciones
            </Link>{' '}
            (v{TERMINOS_VERSION}), incluida la política de reclamos y el tratamiento de mis datos.
          </span>
        </label>
        <Captcha ref={refCaptcha} onToken={setCaptcha} />
        {error && <p className="alerta alerta--error">{error}</p>}
        <button className="btn btn--primario" disabled={enviando}>
          {enviando ? 'Creando cuenta…' : 'Crear cuenta'}
        </button>
      </form>
      <p>
        ¿Ya tienes cuenta? <Link to="/ingresar">Ingresar</Link>
      </p>
    </div>
  );
}