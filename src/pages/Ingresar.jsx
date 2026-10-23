import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../supabase';
import { mensajeError } from '../lib/errores';

export default function Ingresar() {
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const navegar = useNavigate();
  const { state } = useLocation();

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    setEnviando(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password: clave });
    setEnviando(false);
    if (err) return setError(mensajeError(err));
    navegar(state?.desde ?? '/mapa', { replace: true });
  };

  const recuperar = async () => {
    setError('');
    if (!email) return setError('Escribe tu correo y vuelve a presionar "Olvidé mi contraseña".');
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/ingresar`,
    });
    if (err) return setError(mensajeError(err));
    setAviso('Te enviamos un correo para restablecer tu contraseña.');
  };

  return (
    <div className="contenedor seccion formulario-angosto">
      <h1>Ingresar</h1>
      <form onSubmit={enviar} className="formulario">
        <label>
          Correo
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            required
            autoComplete="current-password"
          />
        </label>
        {error && <p className="alerta alerta--error">{error}</p>}
        {aviso && <p className="alerta alerta--ok">{aviso}</p>}
        <button className="btn btn--primario" disabled={enviando}>
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
        <button type="button" className="btn btn--texto" onClick={recuperar}>
          Olvidé mi contraseña
        </button>
      </form>
      <p>
        ¿No tienes cuenta? <Link to="/registro">Crear cuenta</Link>
      </p>
    </div>
  );
}
