/* Service Worker de Retelada (RNF-06, RNF-09 y RF-11).
 *
 * Vive en /public y no pasa por el empaquetador: se sirve tal cual, en la raíz
 * del sitio, que es lo que le da alcance sobre toda la aplicación.
 *
 * Hace tres cosas:
 *   1. Guarda en caché el armazón de la aplicación para que abra sin conexión.
 *   2. Sirve los recursos ya vistos cuando la red no responde.
 *   3. Recibe los avisos push y los muestra como notificación del sistema.
 *
 * No cachea nada de Supabase ni de Mercado Pago: los datos de negocio siempre
 * se piden a la red, para no mostrar precios, reservas ni saldos vencidos.
 */

const VERSION = 'retelada-v1';
const CACHE_ARMAZON = `${VERSION}-armazon`;
const CACHE_RECURSOS = `${VERSION}-recursos`;

// Lo mínimo para que la aplicación dibuje algo sin conexión. Los archivos con
// hash los recoge la caché de recursos a medida que se usan.
const ARMAZON = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/icono-192.png'];

// Orígenes cuyas respuestas nunca se guardan: datos vivos y pasarela de pago.
const SIN_CACHE = ['supabase.co', 'supabase.in', 'mercadopago.com', 'mercadolibre.com', 'challenges.cloudflare.com'];

const esDeDatos = (url) => SIN_CACHE.some((d) => url.hostname.endsWith(d));

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE_ARMAZON)
      .then((cache) => cache.addAll(ARMAZON))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()), // una descarga fallida no debe dejar la versión anterior clavada
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((claves) => Promise.all(claves.filter((c) => !c.startsWith(VERSION)).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (evento) => {
  if (evento.data === 'activar-ahora') self.skipWaiting();
});

self.addEventListener('fetch', (evento) => {
  const peticion = evento.request;
  if (peticion.method !== 'GET') return;

  const url = new URL(peticion.url);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') return;
  if (esDeDatos(url)) return; // a la red, siempre

  // Navegación: red primero, y si no hay, el armazón guardado. Así la aplicación
  // abre sin conexión y React resuelve la ruta en el cliente.
  if (peticion.mode === 'navigate') {
    evento.respondWith(
      fetch(peticion).catch(async () => {
        const cache = await caches.open(CACHE_ARMAZON);
        return (await cache.match('/index.html')) ?? (await cache.match('/')) ?? Response.error();
      }),
    );
    return;
  }

  // Recursos propios (JS, CSS, tipografías, iconos) y teselas del mapa:
  // se entrega lo guardado y se refresca por detrás.
  if (url.origin === self.location.origin || url.hostname.endsWith('tile.openstreetmap.org')) {
    evento.respondWith(
      caches.open(CACHE_RECURSOS).then(async (cache) => {
        const guardado = await cache.match(peticion);
        const red = fetch(peticion)
          .then((respuesta) => {
            if (respuesta.ok && respuesta.status === 200) cache.put(peticion, respuesta.clone());
            return respuesta;
          })
          .catch(() => guardado ?? Response.error());
        return guardado ?? red;
      }),
    );
  }
});

/* ---------------------------------------------------------------------
 * Notificaciones push (RF-11)
 * ------------------------------------------------------------------ */

const AVISO_POR_DEFECTO = {
  title: 'Retelada',
  body: 'Tienes novedades en tu cuenta.',
  url: '/',
};

self.addEventListener('push', (evento) => {
  let aviso = AVISO_POR_DEFECTO;
  try {
    if (evento.data) aviso = { ...AVISO_POR_DEFECTO, ...evento.data.json() };
  } catch {
    // Un cuerpo que no sea JSON no debe impedir que el usuario reciba el aviso
    try {
      const texto = evento.data?.text();
      if (texto) aviso = { ...AVISO_POR_DEFECTO, body: texto };
    } catch {
      /* se usa el aviso por defecto */
    }
  }

  evento.waitUntil(
    self.registration.showNotification(aviso.title, {
      body: aviso.body,
      icon: '/icono-192.png',
      badge: '/icono-192.png',
      lang: 'es-CL',
      // Agrupa por tipo: un segundo aviso del mismo tipo reemplaza al anterior
      // en lugar de apilar notificaciones repetidas.
      tag: aviso.tag ?? 'retelada',
      renotify: Boolean(aviso.tag),
      data: { url: aviso.url ?? '/' },
    }),
  );
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const destino = new URL(evento.notification.data?.url ?? '/', self.location.origin).href;

  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      // Si la aplicación ya está abierta, se reutiliza esa ventana
      for (const ventana of ventanas) {
        if (ventana.url === destino && 'focus' in ventana) return ventana.focus();
      }
      for (const ventana of ventanas) {
        if ('navigate' in ventana && 'focus' in ventana) return ventana.navigate(destino).then((v) => v?.focus());
      }
      return self.clients.openWindow(destino);
    }),
  );
});

// El navegador puede rotar la suscripción por su cuenta. Cuando eso pasa hay que
// volver a registrarla, o los avisos dejan de llegar en silencio.
self.addEventListener('pushsubscriptionchange', (evento) => {
  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ventanas) => {
      ventanas.forEach((v) => v.postMessage({ tipo: 'push-renovar' }));
    }),
  );
});
