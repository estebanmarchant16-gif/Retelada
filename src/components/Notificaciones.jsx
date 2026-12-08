import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { activar, desactivar, estaActivo, hayClaveVapid, permisoActual, soportaPush } from '../lib/push';

// Avisos del navegador (RF-11). El permiso lo concede el usuario por navegador
// y por equipo, así que esta sección describe el estado de ESTE navegador, no
// el de la cuenta: alguien puede tenerlos activos en el teléfono y no en el PC.

// Qué decirle al usuario cuando algo no se puede. Cada motivo tiene su salida.
const MOTIVOS = {
  no_soportado: 'Este navegador no permite avisos. En iPhone hay que instalar la aplicación en la pantalla de inicio primero.',
  denegado: 'Bloqueaste los avisos para este sitio. Para volver a activarlos, cámbialo en los permisos del navegador (el candado junto a la dirección).',
  sin_respuesta: 'No alcanzaste a responder. Vuelve a intentarlo cuando quieras.',
  // Brave desactiva por defecto la mensajería push de Google, y sin ella la
  // suscripción falla aunque el permiso se haya concedido. Es la causa más
  // frecuente de este error, así que se nombra primero.
  fallo_suscripcion:
    'El navegador no pudo suscribirse. Si usas Brave, activa "Usar servicios de Google para la mensajería push" en brave://settings/privacy y reinícialo. Si no, revisa que no estés en una ventana de incógnito.',
  fallo_guardado: 'No pudimos guardar la suscripción. Intenta de nuevo en un momento.',
};

export default function Notificaciones() {
  const [activo, setActivo] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');

  const soportado = soportaPush();
  const permiso = permisoActual();

  useEffect(() => {
    let vigente = true;
    estaActivo()
      .then((r) => vigente && setActivo(r))
      .catch(() => {})
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, []);

  async function alternar() {
    setOcupado(true);
    setError('');
    setAviso('');
    const r = activo ? await desactivar() : await activar();
    if (r.ok) {
      setActivo(!activo);
      setAviso(activo ? 'Ya no recibirás avisos en este navegador.' : 'Listo, este navegador recibirá tus avisos.');
    } else {
      setError(MOTIVOS[r.motivo] ?? 'No pudimos cambiar los avisos. Intenta de nuevo.');
    }
    setOcupado(false);
  }

  // Comprobación de extremo a extremo: sale de la base, pasa por la función de
  // borde y vuelve al navegador. Es la forma de verificar que todo el camino
  // quedó bien, no solo el permiso.
  async function probar() {
    setOcupado(true);
    setError('');
    setAviso('');
    const { data, error: e } = await supabase.functions.invoke('notificar/prueba', { method: 'POST' });
    // Ante un código distinto de 2xx, supabase-js deja data en null y entrega
    // un mensaje genérico. El motivo real viene en el cuerpo de la respuesta,
    // que está en e.context: sin leerlo, un fallo de configuración de la
    // función se ve igual que una suscripción vencida.
    let delCuerpo = null;
    if (e?.context?.json) {
      try {
        delCuerpo = (await e.context.json())?.error ?? null;
      } catch {
        /* la respuesta no era JSON */
      }
    }
    const detalle = data?.error ?? delCuerpo ?? e?.message;
    if (detalle) setError(`No pudimos enviar el aviso de prueba: ${detalle}`);
    else if (data?.enviados === 0) setError('El aviso no llegó a ningún equipo. Vuelve a activar los avisos en este navegador.');
    else setAviso('Aviso enviado. Debería aparecer en un momento.');
    setOcupado(false);
  }

  return (
    <section id="notificaciones" className="cuenta__seccion">
      <h2>Avisos</h2>
      <p className="tenue">
        Te avisamos cuando reservan uno de tus lotes, cuando se confirma un retiro y cuando recibes un mensaje. Nada
        más: no enviamos promociones.
      </p>

      {!hayClaveVapid() ? (
        <p className="tenue">Los avisos no están configurados en este sitio.</p>
      ) : !soportado ? (
        <p className="tenue">{MOTIVOS.no_soportado}</p>
      ) : permiso === 'denied' ? (
        <p className="tenue">{MOTIVOS.denegado}</p>
      ) : (
        <>
          <p>
            En este navegador los avisos están{' '}
            <strong>{cargando ? 'comprobándose…' : activo ? 'activados' : 'desactivados'}</strong>.
          </p>
          <div className="acciones">
            <button type="button" className="btn btn--primario" onClick={alternar} disabled={cargando || ocupado}>
              {activo ? 'Desactivar avisos' : 'Activar avisos'}
            </button>
            {activo && (
              <button type="button" className="btn btn--secundario" onClick={probar} disabled={ocupado}>
                Enviar aviso de prueba
              </button>
            )}
          </div>
          <p className="tenue">
            El permiso es de este navegador. Si usas también el teléfono, actívalos ahí por separado.
          </p>
        </>
      )}

      {aviso && <p className="alerta alerta--ok" role="status">{aviso}</p>}
      {error && <p className="alerta alerta--error">{error}</p>}
    </section>
  );
}
