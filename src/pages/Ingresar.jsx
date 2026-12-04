import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '../supabase';
import { mensajeError } from '../lib/errores';
import { listarFactores, nivelAuth } from '../lib/mfa';
import { useAuth } from '../context/AuthContext';
import CampoClave from '../components/CampoClave';
import CodigoMFA from '../components/CodigoMFA';
import Captcha, { captchaActivo } from '../components/Captcha';

export default function Ingresar() {
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [modoRecuperacion, setModoRecuperacion] = useState(false);
  const [claveNueva, setClaveNueva] = useState('');
  const [claveNueva2, setClaveNueva2] = useState('');
  // Segundo factor: id del factor a verificar, cuando la sesión quedó en aal1
  const [factorMFA, setFactorMFA] = useState(null);
  const [captcha, setCaptcha] = useState(null);
  const refCaptcha = useRef(null);
  const navegar = useNavigate();
  const { state } = useLocation();
  const { recargarNivelAuth } = useAuth();

  const destino = state?.desde ?? '/mapa';

  // Deja la sesión en aal2 si hace falta: devuelve true cuando ya se puede pasar.
  const resolverSegundoFactor = async () => {
    const nivel = await nivelAuth();
    if (!nivel.pendiente) return true;
    const { verificados } = await listarFactores();
    if (!verificados.length) return true; // nada que verificar
    setFactorMFA(verificados[0].id);
    return false;
  };

  // El link del correo de "olvidé mi contraseña" vuelve aquí con una sesión de
  // recuperación: Supabase dispara este evento en vez de dejarte logueado normal.
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((evento) => {
      if (evento === 'PASSWORD_RECOVERY') setModoRecuperacion(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    if (captchaActivo && !captcha) return setError('Espera a que termine la verificación de seguridad.');
    setEnviando(true);
    const { error: err } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: clave,
      options: { captchaToken: captcha ?? undefined },
    });
    // El token del captcha es de un solo uso
    refCaptcha.current?.reiniciar();
    if (err) {
      setEnviando(false);
      return setError(mensajeError(err));
    }
    setClave('');
    try {
      const listo = await resolverSegundoFactor();
      setEnviando(false);
      if (listo) navegar(destino, { replace: true });
    } catch (e) {
      setEnviando(false);
      setError(mensajeError(e));
    }
  };

  // Si llegamos aquí redirigidos por una sesión a medio autenticar, pedimos
  // el código de una vez, sin volver a pedir la contraseña.
  useEffect(() => {
    resolverSegundoFactor().catch(() => null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const alVerificarMFA = async () => {
    await recargarNivelAuth();
    navegar(destino, { replace: true });
  };

  const salirDelDesafio = async () => {
    await supabase.auth.signOut();
    setFactorMFA(null);
    setError('');
  };

  const recuperar = async () => {
    setError('');
    if (!email) return setError('Escribe tu correo y vuelve a presionar "Olvidé mi contraseña".');
    if (captchaActivo && !captcha) return setError('Espera a que termine la verificación de seguridad.');
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/ingresar`,
      captchaToken: captcha ?? undefined,
    });
    refCaptcha.current?.reiniciar();
    if (err) return setError(mensajeError(err));
    setAviso('Te enviamos un correo para restablecer tu contraseña.');
  };

  const guardarClaveNueva = async (e) => {
    e.preventDefault();
    setError('');
    if (claveNueva.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.');
    if (claveNueva !== claveNueva2) return setError('Las contraseñas no coinciden.');
    setEnviando(true);
    const { error: err } = await supabase.auth.updateUser({ password: claveNueva });
    setEnviando(false);
    if (err) return setError(mensajeError(err));
    navegar('/mapa', { replace: true });
  };

  if (factorMFA && !modoRecuperacion) {
    return (
      <div className="contenedor seccion formulario-angosto">
        <h1>Verificación en dos pasos</h1>
        <p>Abre tu aplicación de autenticación y escribe el código de 6 dígitos que muestra para Retelada.</p>
        <CodigoMFA idFactor={factorMFA} textoBoton="Ingresar" onVerificado={alVerificarMFA} autoFocus />
        <button type="button" className="btn btn--texto" onClick={salirDelDesafio}>
          Usar otra cuenta
        </button>
        <p className="nota">
          ¿Perdiste el acceso a la aplicación? Escríbenos desde el correo de tu cuenta y te ayudamos a recuperarla.
        </p>
      </div>
    );
  }

  if (modoRecuperacion) {
    return (
      <div className="contenedor seccion formulario-angosto">
        <h1>Elige tu nueva contraseña</h1>
        <form onSubmit={guardarClaveNueva} className="formulario">
          <label>
            Contraseña nueva
            <CampoClave
              value={claveNueva}
              onChange={(e) => setClaveNueva(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              autoFocus
            />
          </label>
          <label>
            Repite la contraseña nueva
            <CampoClave
              value={claveNueva2}
              onChange={(e) => setClaveNueva2(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </label>
          {error && <p className="alerta alerta--error">{error}</p>}
          <button className="btn btn--primario" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar contraseña'}
          </button>
        </form>
      </div>
    );
  }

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
          <CampoClave
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            required
            autoComplete="current-password"
          />
        </label>
        <Captcha ref={refCaptcha} onToken={setCaptcha} />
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