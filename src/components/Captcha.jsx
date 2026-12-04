import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

// Captcha de Cloudflare Turnstile para los formularios de autenticación.
//
// Supabase valida el token en el servidor (Authentication → Attack Protection),
// así que acá solo hay que obtenerlo y pasarlo en options.captchaToken.
//
// Sin VITE_TURNSTILE_SITE_KEY el componente no dibuja nada y no entrega token.
// Eso permite trabajar en local sin captcha; para probarlo en local, Cloudflare
// publica una clave de prueba que siempre aprueba: 1x00000000000000000000AA.
//
// Importante: el token es de un solo uso. Si el envío falla hay que llamar a
// reiniciar() antes de reintentar, o el segundo intento será rechazado.

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;
const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

// Carga el script una sola vez, aunque haya varios formularios en la sesión.
let cargando = null;
function cargarScript() {
  if (window.turnstile) return Promise.resolve();
  if (cargando) return cargando;
  cargando = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      cargando = null;
      reject(new Error('No se pudo cargar el captcha'));
    };
    document.head.appendChild(s);
  });
  return cargando;
}

export const captchaActivo = Boolean(SITE_KEY);

const Captcha = forwardRef(function Captcha({ onToken }, ref) {
  const contenedor = useRef(null);
  const idWidget = useRef(null);
  const alToken = useRef(onToken);
  alToken.current = onToken;

  useImperativeHandle(ref, () => ({
    // Pide un token nuevo: obligatorio tras un intento fallido.
    reiniciar() {
      if (idWidget.current !== null && window.turnstile) {
        window.turnstile.reset(idWidget.current);
        alToken.current(null);
      }
    },
  }));

  useEffect(() => {
    if (!SITE_KEY) return;
    let vigente = true;

    cargarScript()
      .then(() => {
        // StrictMode monta dos veces en desarrollo: sin esto se dibujan dos widgets
        if (!vigente || !contenedor.current || idWidget.current !== null) return;
        idWidget.current = window.turnstile.render(contenedor.current, {
          sitekey: SITE_KEY,
          language: 'es',
          theme: 'auto',
          callback: (token) => alToken.current(token),
          'expired-callback': () => alToken.current(null),
          'timeout-callback': () => alToken.current(null),
          'error-callback': () => alToken.current(null),
        });
      })
      .catch(() => {
        // Si el script no carga, el formulario queda sin token y Supabase lo
        // rechazará con un mensaje claro. No bloqueamos la interfaz acá.
        if (vigente) alToken.current(null);
      });

    return () => {
      vigente = false;
      if (idWidget.current !== null && window.turnstile) {
        window.turnstile.remove(idWidget.current);
        idWidget.current = null;
      }
    };
  }, []);

  if (!SITE_KEY) return null;
  return <div className="captcha" ref={contenedor} />;
});

export default Captcha;
