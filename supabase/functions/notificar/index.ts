// =====================================================================
// Retelada — Edge Function "notificar": avisos push de eventos de cuenta (RF-11)
//
// Es la única pieza que conoce la clave privada VAPID, igual que la función
// de pagos es la única que conoce la credencial de Mercado Pago. El navegador
// solo recibe la clave pública, que no sirve para firmar.
//
// Rutas (todas bajo /functions/v1/notificar):
//   POST /          la base pide un envío. Se autentica con la cabecera
//                   X-Retelada-Firma, que debe coincidir con PUSH_SECRET.
//                   Cuerpo: { usuario, titulo, cuerpo, url, tag }
//   POST /prueba    el propio usuario se manda un aviso a sus equipos, para
//                   comprobar que los permisos quedaron bien. Usa su sesión.
//
// Por qué una suscripción puede caducar: el servicio push del navegador
// (Google, Mozilla, Apple) la invalida cuando el usuario desinstala la
// aplicación o limpia los datos del sitio. Responde 404 o 410 y aquí se borra
// de la base, para no acumular destinos muertos.
//
// Importante: desplegar con "Verify JWT" DESACTIVADO. La base llama sin sesión
// y se autentica con la firma compartida; /prueba valida la sesión aquí mismo.
//
// Secretos (Edge Functions → Secrets):
//   PUSH_SECRET       obligatorio. La misma cadena guardada en Vault como
//                     'push_secreto'. Autentica las llamadas de la base.
//   VAPID_KEYS        obligatorio. El JSON que imprime scripts/generar-vapid.mjs.
//   VAPID_SUBJECT     obligatorio. "mailto:retelada@gmail.com".
//   SB_SECRET_KEY     obligatorio. Clave secreta "sb_secret_…" del proyecto.
// =====================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2';
import * as webpush from 'jsr:@negrel/webpush@0.5.0';

const PUSH_SECRET = Deno.env.get('PUSH_SECRET') ?? '';
const VAPID_KEYS = Deno.env.get('VAPID_KEYS') ?? '';
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:retelada@gmail.com';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const CLAVE_SERVICIO = Deno.env.get('SB_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

if (!CLAVE_SERVICIO) console.error('Falta SB_SECRET_KEY: la función no puede consultar la base.');
if (!VAPID_KEYS) console.error('Falta VAPID_KEYS: no se puede firmar ningún aviso.');
if (!PUSH_SECRET) console.error('Falta PUSH_SECRET: las llamadas de la base se rechazarán.');

const db = createClient(SUPABASE_URL, CLAVE_SERVICIO, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// La ruta /prueba la llama el navegador desde otro dominio (la página está en
// Cloudflare Pages y la función en Supabase), así que necesita CORS. Sin esto
// el navegador aborta en la petición OPTIONS previa y el POST nunca sale.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retelada-firma',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });

// ---------------------------------------------------------------------
// Servidor de aplicación VAPID. Se construye una sola vez por instancia:
// importar las claves es costoso y no cambia entre peticiones.
// ---------------------------------------------------------------------
let servidor: webpush.ApplicationServer | null = null;

async function servidorPush(): Promise<webpush.ApplicationServer> {
  if (servidor) return servidor;
  const claves = await webpush.importVapidKeys(JSON.parse(VAPID_KEYS));
  servidor = await webpush.ApplicationServer.new({
    contactInformation: VAPID_SUBJECT,
    vapidKeys: claves,
  });
  return servidor;
}

type Suscripcion = { endpoint: string; keys: { p256dh: string; auth: string } };

// ---------------------------------------------------------------------
// Envío a todos los equipos de una persona.
// Las suscripciones muertas se borran; el resto de los errores se registran
// pero no se propagan: un aviso que no sale nunca debe romper una operación.
// ---------------------------------------------------------------------
async function enviar(
  usuario: string,
  aviso: { titulo: string; cuerpo: string; url?: string; tag?: string },
): Promise<{ enviados: number; caducados: number; equipos: number }> {
  const { data, error } = await db.from('usuario').select('preferencias').eq('id_usuario', usuario).maybeSingle();
  if (error) {
    console.error('No se pudo leer las suscripciones:', error.message);
    return { enviados: 0, caducados: 0, equipos: 0 };
  }

  const suscripciones: Suscripcion[] = Array.isArray(data?.preferencias?.push) ? data.preferencias.push : [];
  if (suscripciones.length === 0) return { enviados: 0, caducados: 0, equipos: 0 };

  const app = await servidorPush();
  const carga = JSON.stringify({
    title: aviso.titulo,
    body: aviso.cuerpo,
    url: aviso.url ?? '/',
    tag: aviso.tag,
  });

  let enviados = 0;
  let caducados = 0;

  // En serie: son pocos equipos por persona (tope de 5) y así un servicio push
  // lento no deja la función sin descriptores.
  for (const suscripcion of suscripciones) {
    try {
      await app.subscribe(suscripcion).pushTextMessage(carga, {
        ttl: 60 * 60 * 24, // un día: pasado eso el aviso ya no es útil
        urgency: webpush.Urgency.High,
        topic: aviso.tag?.slice(0, 32),
      });
      enviados++;
    } catch (e) {
      if (e instanceof webpush.PushMessageError && e.isGone()) {
        // El navegador ya no existe para este endpoint: se limpia la base
        caducados++;
        await db.rpc('_push_caducada', { p_usuario: usuario, p_endpoint: suscripcion.endpoint });
      } else {
        console.error('Fallo al enviar el aviso:', String(e));
      }
    }
  }

  return { enviados, caducados, equipos: suscripciones.length };
}

// ---------------------------------------------------------------------
// Identificación del usuario para /prueba
// ---------------------------------------------------------------------
async function usuarioDe(req: Request): Promise<string | null> {
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const { data, error } = await db.auth.getUser(jwt);
  if (error) console.error('No se pudo identificar al usuario:', error.message);
  return error ? null : (data.user?.id ?? null);
}

// Comparación en tiempo constante: una comparación normal filtra, por lo que
// tarda, cuántos caracteres del secreto acertó quien lo está adivinando.
function firmaValida(recibida: string): boolean {
  if (!PUSH_SECRET || recibida.length !== PUSH_SECRET.length) return false;
  let diferencia = 0;
  for (let i = 0; i < PUSH_SECRET.length; i++) diferencia |= recibida.charCodeAt(i) ^ PUSH_SECRET.charCodeAt(i);
  return diferencia === 0;
}

// ---------------------------------------------------------------------
Deno.serve(async (req) => {
  const ruta = new URL(req.url).pathname.replace(/^\/notificar/, '') || '/';

  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
  if (!VAPID_KEYS) return json({ error: 'Faltan las claves VAPID en la función.' }, 500);

  // --- Aviso de prueba, pedido por el propio usuario ---
  if (ruta === '/prueba') {
    const uid = await usuarioDe(req);
    if (!uid) return json({ error: 'Debes iniciar sesión.' }, 401);
    const r = await enviar(uid, {
      titulo: 'Aviso de prueba',
      cuerpo: 'Si ves esto, las notificaciones de Retelada están funcionando.',
      url: '/cuenta#notificaciones',
      tag: 'prueba',
    });
    if (r.equipos === 0) return json({ error: 'Este navegador no está suscrito.' }, 400);
    return json(r);
  }

  // --- Envío pedido por la base de datos ---
  if (!firmaValida(req.headers.get('X-Retelada-Firma') ?? '')) {
    return json({ error: 'Firma no válida.' }, 401);
  }

  const { usuario, titulo, cuerpo, url, tag } = await req.json().catch(() => ({}));
  if (!usuario || !titulo || !cuerpo) return json({ error: 'Faltan datos del aviso.' }, 400);

  return json(await enviar(usuario, { titulo, cuerpo, url, tag }));
});
