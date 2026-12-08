// Notificaciones push del navegador (RF-11).
//
// La suscripción se guarda dentro de usuario.preferencias, que ya existe en el
// modelo: no agrega entidades ni campos. Cada navegador produce una suscripción
// distinta, así que se conserva una lista y cada equipo se identifica por su
// endpoint, que es único y lo asigna el servicio push del navegador.

import { supabase } from '../supabase';

const CLAVE_PUBLICA = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';

// El navegador espera la clave VAPID como bytes, no como el texto en base64url
// que entrega el generador.
function aBytes(base64url) {
  const relleno = '='.repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + relleno).replace(/-/g, '+').replace(/_/g, '/');
  const binario = atob(base64);
  return Uint8Array.from(binario, (c) => c.charCodeAt(0));
}

// El soporte real depende del navegador y del contexto: iOS solo lo ofrece
// cuando la aplicación está instalada en la pantalla de inicio.
export function soportaPush() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    Boolean(CLAVE_PUBLICA)
  );
}

export const hayClaveVapid = () => Boolean(CLAVE_PUBLICA);

export const permisoActual = () => (typeof Notification === 'undefined' ? 'default' : Notification.permission);

async function registro() {
  if (!('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.ready;
}

// Suscripción de ESTE navegador, si ya existe.
export async function suscripcionActual() {
  try {
    const reg = await registro();
    return (await reg?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

// El permiso y la suscripción son del NAVEGADOR; el registro que decide a
// quién se le envía está en la base y es por CUENTA. Al cambiar de cuenta en
// el mismo navegador las dos cosas dejan de coincidir: el navegador sigue
// suscrito y la cuenta nueva no tiene ningún equipo. Por eso aquí se consulta
// también la base, y si falta el registro se repone en silencio: la
// suscripción del navegador ya existe y el usuario ya dio su permiso.
export async function estaActivo() {
  if (permisoActual() !== 'granted') return false;
  const suscripcion = await suscripcionActual();
  if (!suscripcion) return false;

  const { data, error } = await supabase.rpc('push_equipos');
  if (error) return true; // sin respuesta del servidor, se cree lo que dice el navegador
  if (data > 0) return true;

  const { error: errorAlta } = await supabase.rpc('registrar_push', { p_suscripcion: suscripcion.toJSON() });
  return !errorAlta;
}

// Alta: pide permiso, suscribe en el navegador y guarda en la base.
// Devuelve { ok } o { ok: false, motivo } para que la interfaz explique qué pasó.
export async function activar() {
  if (!soportaPush()) return { ok: false, motivo: 'no_soportado' };

  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') return { ok: false, motivo: permiso === 'denied' ? 'denegado' : 'sin_respuesta' };

  const reg = await registro();
  if (!reg) return { ok: false, motivo: 'no_soportado' };

  let suscripcion = await reg.pushManager.getSubscription();
  if (!suscripcion) {
    try {
      suscripcion = await reg.pushManager.subscribe({
        userVisibleOnly: true, // todo aviso se muestra al usuario; no hay push silencioso
        applicationServerKey: aBytes(CLAVE_PUBLICA),
      });
    } catch {
      return { ok: false, motivo: 'fallo_suscripcion' };
    }
  }

  const { error } = await supabase.rpc('registrar_push', { p_suscripcion: suscripcion.toJSON() });
  if (error) return { ok: false, motivo: 'fallo_guardado', detalle: error.message };
  return { ok: true };
}

// Baja: borra la suscripción de la base y la cancela en el navegador. Se borra
// primero en la base, porque si eso falla el usuario seguiría recibiendo avisos
// sin tener forma de detenerlos.
export async function desactivar() {
  const suscripcion = await suscripcionActual();
  if (!suscripcion) return { ok: true };

  const { error } = await supabase.rpc('olvidar_push', { p_endpoint: suscripcion.endpoint });
  if (error) return { ok: false, motivo: 'fallo_guardado', detalle: error.message };

  try {
    await suscripcion.unsubscribe();
  } catch {
    /* ya no existe en el navegador; en la base quedó borrada, que es lo que importa */
  }
  return { ok: true };
}

// El navegador puede rotar la suscripción por su cuenta. El Service Worker nos
// avisa y aquí se vuelve a registrar, para que los avisos no se corten en silencio.
export async function renovar() {
  if (!soportaPush() || permisoActual() !== 'granted') return;
  const reg = await registro();
  const suscripcion = await reg?.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: aBytes(CLAVE_PUBLICA),
  });
  if (suscripcion) await supabase.rpc('registrar_push', { p_suscripcion: suscripcion.toJSON() });
}
