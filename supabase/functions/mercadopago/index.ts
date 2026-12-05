// =====================================================================
// Retelada — Edge Function "mercadopago": cobros con Mercado Pago (Checkout Pro)
//   * Cargo de reserva de un lote (órdenes "RT…")
//   * Pago de un plan de comprador Plus o Premium (órdenes "SUS…", v0.6)
//
// Rutas (todas bajo /functions/v1/mercadopago):
//   POST /iniciar    { id_transaccion }  → crea la preferencia y devuelve { url } (init_point)
//   POST /suscribir  { plan }            → igual, para pagar un plan ('plus' o 'premium')
//   POST /webhook                         → Mercado Pago avisa cada pago (fuente principal de verdad)
//   GET  /retorno                         → vuelve el comprador desde el checkout (back_urls)
//   POST /verificar  { id_transaccion }  → revisa en la pasarela un pago que quedó pendiente
//   POST /conciliar                       → reservas vencidas, planes por resolver o vencer y devoluciones
//
// Consistencia entre la pasarela y el registro local:
//   1. Identificación unívoca: cada intento tiene su propia external_reference; el id del pago
//      de Mercado Pago es único en la base de datos.
//   2. Consulta antes de concluir: nunca se confía en los parámetros del retorno; el estado se
//      lee de GET /v1/payments/{id} o se busca por external_reference.
//   3. Compensación: un pago aprobado se completa en diferido aunque el aviso llegue tarde; si la
//      reserva ya no se sostiene (o el pago está duplicado), se devuelve en la pasarela y queda
//      registrado, sin duplicar devoluciones (X-Idempotency-Key).
//
// Importante: desplegar con "Verify JWT" DESACTIVADO (Mercado Pago llama a /webhook y /retorno
// sin sesión). Las rutas que lo necesitan validan la sesión del usuario aquí mismo.
//
// Secretos (Edge Functions → Secrets):
//   SITE_URL          obligatorio. URL pública de la página, sin "/" final.
//   MP_ACCESS_TOKEN   obligatorio. Access Token de la aplicación (de prueba o de producción).
//   MP_WEBHOOK_SECRET recomendado. Clave secreta de Webhooks de la aplicación (valida la firma).
//   SB_SECRET_KEY     obligatorio si el proyecto migró a las llaves de API nuevas: la clave
//                     secreta "sb_secret_…" (Project Settings → API Keys). Al migrar a firmas
//                     asimétricas, la SUPABASE_SERVICE_ROLE_KEY heredada deja de ser válida y
//                     todas las llamadas de esta función a Supabase fallan en silencio.
// =====================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2';

const API = 'https://api.mercadopago.com';
const TOKEN = Deno.env.get('MP_ACCESS_TOKEN') ?? '';
const WEBHOOK_SECRET = Deno.env.get('MP_WEBHOOK_SECRET') ?? '';
const SITE_URL = (Deno.env.get('SITE_URL') ?? '').replace(/\/+$/, '');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const FUNCION_URL = `${SUPABASE_URL}/functions/v1/mercadopago`;

// Clave de servicio: se prefiere la nueva ("sb_secret_…"); la heredada queda como respaldo
// para proyectos que aún no migraron.
const CLAVE_SERVICIO = Deno.env.get('SB_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
if (!CLAVE_SERVICIO) console.error('Falta SB_SECRET_KEY (o SUPABASE_SERVICE_ROLE_KEY): la función no puede consultar la base.');

const db = createClient(SUPABASE_URL, CLAVE_SERVICIO, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const redirigir = (tx: string | null, resultado: string) =>
  new Response(null, {
    status: 303,
    headers: { Location: `${SITE_URL}/pago/resultado?r=${resultado}${tx ? `&tx=${tx}` : ''}` },
  });
// Los pagos de planes vuelven a la página de planes
const redirigirPlan = (resultado: string) =>
  new Response(null, { status: 303, headers: { Location: `${SITE_URL}/planes?r=${resultado}` } });
const esPlan = (orden: string | null | undefined) => String(orden ?? '').startsWith('SUS');

// ---------------------------------------------------------------------
// Llamadas a Mercado Pago
// ---------------------------------------------------------------------
type Respuesta = { ok: boolean; status: number; datos: Record<string, unknown> | null };

async function mp(metodo: string, ruta: string, cuerpo?: unknown, extra: Record<string, string> = {}): Promise<Respuesta> {
  try {
    const r = await fetch(API + ruta, {
      method: metodo,
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...extra },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    const datos = await r.json().catch(() => null);
    if (!r.ok) console.error('MP respondió error', metodo, ruta, r.status, datos);
    return { ok: r.ok, status: r.status, datos };
  } catch (e) {
    console.error('Mercado Pago no respondió', metodo, ruta, e);
    return { ok: false, status: 0, datos: null };
  }
}

type Pago = Record<string, unknown> & { id: number | string; status: string; external_reference?: string };

const obtenerPago = async (id: string): Promise<Pago | null> => {
  const r = await mp('GET', `/v1/payments/${id}`);
  return r.ok && r.datos?.id ? (r.datos as Pago) : null;
};

// Todos los pagos de una orden (external_reference), los aprobados primero
async function pagosDeOrden(orden: string): Promise<Pago[] | null> {
  const r = await mp('GET', `/v1/payments/search?external_reference=${encodeURIComponent(orden)}&sort=date_created&criteria=desc`);
  if (!r.ok || !Array.isArray(r.datos?.results)) return null;
  const pagos = r.datos.results as Pago[];
  return pagos.sort((a, b) => Number(b.status === 'approved') - Number(a.status === 'approved'));
}

const aprobado = (p: Pago) => p.status === 'approved';
// Estados en los que ya no habrá cobro para este pago
const SIN_COBRO = ['rejected', 'cancelled', 'refunded', 'charged_back'];
const estaDevuelto = (p: Pago) =>
  p.status === 'refunded' || Number(p.transaction_amount_refunded ?? 0) >= Number(p.transaction_amount ?? 0);

// ---------------------------------------------------------------------
// Devolución en la pasarela (compensación). Idempotente en Mercado Pago por X-Idempotency-Key
// y en la base de datos por el id del pago (CP-36).
// ---------------------------------------------------------------------
// registrar: 'reserva' (cargo de reserva), 'plan' (pago de plan) o false (cobro duplicado, no se registra)
async function devolver(idPago: string, registrar: 'reserva' | 'plan' | false = 'reserva'): Promise<boolean> {
  let r = await mp('POST', `/v1/payments/${idPago}/refunds`, {}, { 'X-Idempotency-Key': `devolucion-${idPago}` });
  let hecha = r.ok && ['approved', 'in_process', 'pending'].includes(String(r.datos?.status));
  if (!hecha) {
    // Puede que ya se haya devuelto antes: se consulta antes de concluir
    const p = await obtenerPago(idPago);
    hecha = p != null && estaDevuelto(p);
  }
  if (!hecha) {
    console.error('Devolución pendiente', idPago, r.status, r.datos);
    return false; // queda marcada; /conciliar la reintenta
  }
  if (registrar === 'reserva') await db.rpc('pago_registrar_devolucion', { p_token: idPago, p_cod_autorizacion: null });
  if (registrar === 'plan') await db.rpc('suscripcion_registrar_devolucion', { p_token: idPago });
  return true;
}

// ---------------------------------------------------------------------
// Aplica al registro local lo que la pasarela informa de un pago.
// Devuelve: confirmada | ya_registrado | rechazado | devuelto | devolucion_pendiente | en_curso | desconocido
// ---------------------------------------------------------------------
async function aplicarPago(p: Pago): Promise<{ r: string; tx: string | null }> {
  const orden = String(p.external_reference ?? '');
  if (esPlan(orden)) return { r: await aplicarPagoPlan(p), tx: null };
  const esAprobado = aprobado(p);
  if (!esAprobado && !SIN_COBRO.includes(p.status)) {
    const { data } = await db.rpc('pago_consultar', { p_token: null, p_orden: orden });
    return { r: 'en_curso', tx: data?.[0]?.id_transaccion ?? null }; // pendiente / en proceso: no se presume nada
  }
  const { data: resultado, error } = await db.rpc('pago_resolver_mp', {
    p_orden: orden,
    p_id_pasarela: String(p.id),
    p_autorizado: esAprobado,
    p_monto: esAprobado ? Math.round(Number(p.transaction_amount)) : null,
    p_detalle: p.status_detail ? String(p.status_detail) : null,
    p_ultimos4: (p.card as { last_four_digits?: string } | undefined)?.last_four_digits ?? null,
  });
  const { data: fila } = await db.rpc('pago_consultar', { p_token: null, p_orden: orden });
  const tx = fila?.[0]?.id_transaccion ?? null;
  if (error) {
    console.error('pago_resolver_mp', error);
    return { r: 'en_curso', tx }; // el pago existe en la pasarela: se completa en diferido
  }
  if (resultado === 'pago_duplicado') {
    // La orden ya tenía un pago aprobado: este segundo cobro se devuelve y no se registra como pago
    const ok = await devolver(String(p.id), false);
    return { r: ok ? 'ya_registrado' : 'devolucion_pendiente', tx };
  }
  if (resultado === 'requiere_devolucion') {
    const ok = await devolver(String(p.id));
    return { r: ok ? 'devuelto' : 'devolucion_pendiente', tx };
  }
  return { r: resultado === 'anulado' ? 'devuelto' : (resultado as string), tx };
}

// Lo mismo para el pago de un plan.
// Devuelve: activada | ya_registrado | rechazado | devuelto | devolucion_pendiente | en_curso | desconocido
async function aplicarPagoPlan(p: Pago): Promise<string> {
  const esAprobado = aprobado(p);
  if (!esAprobado && !SIN_COBRO.includes(p.status)) return 'en_curso';
  const { data: resultado, error } = await db.rpc('suscripcion_resolver_mp', {
    p_orden: String(p.external_reference),
    p_id_pasarela: String(p.id),
    p_autorizado: esAprobado,
    p_monto: esAprobado ? Math.round(Number(p.transaction_amount)) : null,
    p_detalle: p.status_detail ? String(p.status_detail) : null,
    p_ultimos4: (p.card as { last_four_digits?: string } | undefined)?.last_four_digits ?? null,
  });
  if (error) {
    console.error('suscripcion_resolver_mp', error);
    return 'en_curso'; // se completa en diferido (webhook repetido o /conciliar)
  }
  if (resultado === 'pago_duplicado') {
    // Segundo cobro de la misma orden: se devuelve y no se registra
    return (await devolver(String(p.id), false)) ? 'ya_registrado' : 'devolucion_pendiente';
  }
  if (resultado === 'requiere_devolucion') {
    // El monto no coincide con el precio del plan: el plan no se activa y el pago se devuelve
    return (await devolver(String(p.id), 'plan')) ? 'devuelto' : 'devolucion_pendiente';
  }
  return resultado as string;
}

// Cierra un intento vencido sin pago (reserva o plan)
async function cerrarIntento(orden: string): Promise<boolean> {
  const { data } = await db.rpc(esPlan(orden) ? 'suscripcion_cerrar_intento' : 'pago_cerrar_intento', { p_orden: orden });
  return Boolean(data);
}

// Resuelve una orden consultando la pasarela (sin aviso previo). 'pendiente' = la pasarela no respondió.
async function resolverOrden(orden: string, vencida = false): Promise<{ r: string; tx: string | null }> {
  const pagos = await pagosDeOrden(orden);
  if (pagos === null) return { r: 'pendiente', tx: null };
  if (pagos.length === 0) {
    if (!vencida) return { r: 'sin_pago', tx: null };
    return { r: (await cerrarIntento(orden)) ? 'rechazado' : 'sin_pago', tx: null };
  }
  let resultado = { r: 'en_curso', tx: null as string | null };
  for (const p of pagos) {
    resultado = await aplicarPago(p);
    if (['confirmada', 'activada', 'ya_registrado', 'devuelto'].includes(resultado.r)) return resultado;
  }
  if (resultado.r === 'en_curso' && vencida) {
    if (await cerrarIntento(orden)) return { r: 'rechazado', tx: resultado.tx };
  }
  return resultado;
}

// ---------------------------------------------------------------------
// Sesión del usuario (para las rutas que la exigen)
// ---------------------------------------------------------------------
async function usuarioDe(req: Request): Promise<string | null> {
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const { data, error } = await db.auth.getUser(jwt);
  // Se registra el motivo: sin esto, un fallo de credenciales del servidor se ve
  // igual que una sesión ausente, y el usuario solo lee "Debes iniciar sesión".
  if (error) console.error('No se pudo identificar al usuario:', error.message);
  return error ? null : data.user?.id ?? null;
}

// ---------------------------------------------------------------------
// POST /iniciar
// ---------------------------------------------------------------------
async function iniciar(req: Request): Promise<Response> {
  const uid = await usuarioDe(req);
  if (!uid) return json({ error: 'Debes iniciar sesión.' });
  const { id_transaccion } = await req.json().catch(() => ({}));
  if (!id_transaccion) return json({ error: 'Falta la reserva.' });
  if (!SITE_URL || !TOKEN) return json({ error: 'Falta configurar SITE_URL o MP_ACCESS_TOKEN en la función.' });

  // Si hay un intento anterior, primero se revisa en la pasarela: nunca dos cobros por la misma reserva
  const { data: previo } = await db.rpc('pago_pendiente', { p_id_transaccion: id_transaccion, p_uid: uid });
  if (!previo?.[0]) return json({ error: 'Reserva no encontrada.' });
  if (previo[0].estado_transaccion !== 'pendiente_pago') {
    return json(previo[0].estado_transaccion === 'reservada' ? { estado: 'pagada' } : { estado: 'descartada', error: 'Esta reserva ya no está pendiente de pago.' });
  }
  if (previo[0].orden) {
    const { r } = await resolverOrden(previo[0].orden);
    if (r === 'confirmada' || r === 'ya_registrado') return json({ estado: 'pagada' });
    if (r === 'pendiente') return json({ error: 'No pudimos consultar tu pago anterior. Intenta en unos minutos.' });
    if (r === 'rechazado') return json({ estado: 'descartada', error: 'El pago anterior fue rechazado y la reserva se liberó. Vuelve a reservar el lote.' });
    // 'sin_pago' o 'en_curso': se cierra ese intento y se crea uno nuevo
    const { data: abiertas } = await db.rpc('pago_preferencias_abiertas', { p_id_transaccion: id_transaccion });
    for (const { preferencia } of abiertas ?? []) {
      // Se expira la preferencia anterior para que no se pueda pagar dos veces (mejor esfuerzo)
      await mp('PUT', `/checkout/preferences/${preferencia}`, { expires: true, expiration_date_to: new Date(Date.now() - 60000).toISOString() });
    }
  }

  const { data: nuevo, error } = await db.rpc('pago_iniciar', { p_id_transaccion: id_transaccion, p_uid: uid });
  if (error || !nuevo?.[0]) return json({ error: error?.message ?? 'No se pudo iniciar el pago.' });
  const pago = nuevo[0];

  const { data: info } = await db.rpc('pago_pendiente', { p_id_transaccion: id_transaccion, p_uid: uid });
  const expira = new Date(Date.now() + 15 * 60000).toISOString();
  const creada = await mp('POST', '/checkout/preferences', {
    items: [{ id: pago.orden_compra, title: 'Cargo de reserva Retelada', quantity: 1, unit_price: pago.monto, currency_id: 'CLP' }],
    external_reference: pago.orden_compra,
    notification_url: `${FUNCION_URL}/webhook?source_news=webhooks`,
    back_urls: {
      success: `${FUNCION_URL}/retorno?ref=${pago.orden_compra}`,
      pending: `${FUNCION_URL}/retorno?ref=${pago.orden_compra}`,
      failure: `${FUNCION_URL}/retorno?ref=${pago.orden_compra}`,
    },
    auto_return: 'approved',
    binary_mode: true, // solo aprobado o rechazado: sin pagos "pendientes" que dejen el lote bloqueado
    expires: true,
    expiration_date_to: expira,
    statement_descriptor: 'RETELADA',
    metadata: { id_transaccion, monto_esperado: info?.[0]?.monto ?? pago.monto },
  });
  if (!creada.ok || !creada.datos?.id || !creada.datos?.init_point) {
    console.error('Crear preferencia', creada.status, creada.datos);
    return json({ error: 'Mercado Pago no está disponible en este momento. Tu reserva sigue guardada: intenta pagar de nuevo.' });
  }
  const { error: errPref } = await db.rpc('pago_registrar_preferencia', { p_id_pago: pago.id_pago, p_preferencia: String(creada.datos.id) });
  if (errPref) {
    console.error('Registrar preferencia', errPref);
    return json({ error: 'No se pudo preparar el pago. Intenta de nuevo.' });
  }
  return json({ url: creada.datos.init_point });
}

// ---------------------------------------------------------------------
// POST /webhook  (aviso de Mercado Pago; debe responder 200 rápido)
// ---------------------------------------------------------------------
async function firmaValida(req: Request, url: URL): Promise<boolean> {
  if (!WEBHOOK_SECRET) return true; // sin secreto configurado no se valida (solo para pruebas)
  const firma = req.headers.get('x-signature') ?? '';
  const partes = Object.fromEntries(firma.split(',').map((p) => p.trim().split('=', 2) as [string, string]));
  const ts = partes.ts;
  const v1 = partes.v1;
  const dataId = url.searchParams.get('data.id') ?? '';
  const requestId = req.headers.get('x-request-id') ?? '';
  if (!ts || !v1) return false;
  const manifiesto = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const hmac = await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(manifiesto));
  const hex = [...new Uint8Array(hmac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex === v1;
}

async function webhook(req: Request, url: URL): Promise<Response> {
  const cuerpo = await req.json().catch(() => ({}));
  const tipo = cuerpo.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic');
  const id = cuerpo.data?.id ?? url.searchParams.get('data.id') ?? url.searchParams.get('id');
  if (tipo !== 'payment' || !id) return json({ ok: true, ignorado: true }); // merchant_order y otros avisos no se usan
  if (!(await firmaValida(req, url))) {
    console.error('Webhook con firma inválida', id);
    return json({ error: 'firma inválida' }, 401);
  }
  // Nunca se confía en el aviso: se consulta el pago en la pasarela
  const p = await obtenerPago(String(id));
  if (!p) return json({ error: 'pago no disponible' }, 500); // Mercado Pago reintentará
  if (!p.external_reference) return json({ ok: true, ignorado: true });
  const { r } = await aplicarPago(p);
  return json({ ok: true, resultado: r });
}

// ---------------------------------------------------------------------
// GET /retorno  (vuelve el comprador; los parámetros solo orientan, el estado se consulta)
// ---------------------------------------------------------------------
async function retorno(url: URL): Promise<Response> {
  const orden = url.searchParams.get('ref') ?? url.searchParams.get('external_reference');
  const idPago = url.searchParams.get('payment_id') ?? url.searchParams.get('collection_id');
  if (idPago && idPago !== 'null') {
    const p = await obtenerPago(idPago);
    if (p?.external_reference) {
      const { r, tx } = await aplicarPago(p);
      return esPlan(p.external_reference) ? redirigirPlan(r) : redirigir(tx, r);
    }
  }
  if (!orden) return redirigir(null, 'desconocido');
  const { r, tx } = await resolverOrden(orden);
  if (esPlan(orden)) return redirigirPlan(r === 'sin_pago' ? 'anulado' : r);
  if (r === 'sin_pago') {
    const { data } = await db.rpc('pago_consultar', { p_token: null, p_orden: orden });
    return redirigir(data?.[0]?.id_transaccion ?? null, 'anulado');
  }
  return redirigir(tx, r);
}

// ---------------------------------------------------------------------
// POST /suscribir  { plan }  (pago de un plan Plus o Premium)
// ---------------------------------------------------------------------
async function suscribir(req: Request): Promise<Response> {
  const uid = await usuarioDe(req);
  if (!uid) return json({ error: 'Debes iniciar sesión.' });
  const { plan } = await req.json().catch(() => ({}));
  if (!['plus', 'premium'].includes(plan)) return json({ error: 'Plan no válido.' });
  if (!SITE_URL || !TOKEN) return json({ error: 'Falta configurar SITE_URL o MP_ACCESS_TOKEN en la función.' });

  // Antes de abrir otro intento se revisan los anteriores en la pasarela: si alguno ya se pagó,
  // no se cobra de nuevo; los que no, se cierran y su preferencia se expira.
  const { data: abiertos } = await db.rpc('suscripcion_intentos_abiertos', { p_uid: uid });
  for (const { orden, preferencia } of abiertos ?? []) {
    const { r } = await resolverOrden(orden);
    if (r === 'activada' || r === 'ya_registrado') return json({ estado: 'activada' });
    if (r === 'pendiente') return json({ error: 'No pudimos revisar tu pago anterior. Intenta en unos minutos.' });
    if (r === 'en_curso') return json({ error: 'Tienes un pago de plan en proceso. Espera unos minutos antes de intentar de nuevo.' });
    if (preferencia) {
      await mp('PUT', `/checkout/preferences/${preferencia}`, { expires: true, expiration_date_to: new Date(Date.now() - 60000).toISOString() });
    }
    await cerrarIntento(orden);
  }

  const { data: nuevo, error } = await db.rpc('suscripcion_iniciar', { p_uid: uid, p_nivel: plan });
  if (error || !nuevo?.[0]) return json({ error: error?.message ?? 'No se pudo iniciar el pago.' });
  const pago = nuevo[0];
  const retorno = `${FUNCION_URL}/retorno?ref=${pago.orden_compra}`;
  const creada = await mp('POST', '/checkout/preferences', {
    items: [{ id: pago.orden_compra, title: pago.titulo, quantity: 1, unit_price: pago.monto, currency_id: 'CLP' }],
    external_reference: pago.orden_compra,
    notification_url: `${FUNCION_URL}/webhook?source_news=webhooks`,
    back_urls: { success: retorno, pending: retorno, failure: retorno },
    auto_return: 'approved',
    binary_mode: true,
    expires: true,
    expiration_date_to: new Date(Date.now() + 15 * 60000).toISOString(),
    statement_descriptor: 'RETELADA',
    metadata: { plan, monto_esperado: pago.monto },
  });
  if (!creada.ok || !creada.datos?.id || !creada.datos?.init_point) {
    console.error('Crear preferencia de plan', creada.status, creada.datos);
    await cerrarIntento(pago.orden_compra);
    return json({ error: 'Mercado Pago no está disponible en este momento. Intenta de nuevo en unos minutos.' });
  }
  const { error: errPref } = await db.rpc('pago_registrar_preferencia', { p_id_pago: pago.id_pago, p_preferencia: String(creada.datos.id) });
  if (errPref) console.error('Registrar preferencia de plan', errPref); // el intento se resuelve igual por su orden
  return json({ url: creada.datos.init_point });
}

// ---------------------------------------------------------------------
// POST /verificar  (el comprador pide revisar un pago que quedó pendiente)
// ---------------------------------------------------------------------
async function verificar(req: Request): Promise<Response> {
  const uid = await usuarioDe(req);
  if (!uid) return json({ error: 'Debes iniciar sesión.' });
  const { id_transaccion } = await req.json().catch(() => ({}));
  const { data: previo } = await db.rpc('pago_pendiente', { p_id_transaccion: id_transaccion, p_uid: uid });
  if (!previo?.[0]) return json({ error: 'Reserva no encontrada.' });
  if (previo[0].estado_transaccion === 'reservada') return json({ resultado: 'ya_registrado' });
  if (!previo[0].orden) return json({ resultado: 'sin_intento' });
  const { r } = await resolverOrden(previo[0].orden);
  return json({ resultado: r === 'sin_pago' ? 'sin_intento' : r });
}

// ---------------------------------------------------------------------
// POST /conciliar  (al abrir Mis reservas, Mi tienda o Administración)
// ---------------------------------------------------------------------
async function conciliar(req: Request): Promise<Response> {
  if (!(await usuarioDe(req))) return json({ error: 'Debes iniciar sesión.' });
  const { data: pendientes } = await db.rpc('pagos_por_conciliar');
  const resumen: Record<string, number> = {};
  for (const item of pendientes ?? []) {
    let r = 'omitido';
    if (item.accion === 'expirar') {
      const { data } = await db.rpc('transaccion_expirar', { p_id_transaccion: item.id_transaccion });
      r = data ? 'expirada' : 'omitido';
    } else if (item.accion === 'resolver') {
      r = (await resolverOrden(item.orden, true)).r;
    } else if (item.accion === 'devolver') {
      r = (await devolver(item.id_pasarela)) ? 'devuelto' : 'devolucion_pendiente';
    }
    resumen[r] = (resumen[r] ?? 0) + 1;
  }
  // Planes: intentos abiertos con más de 20 minutos, devoluciones pendientes y vencimientos
  const { data: planes } = await db.rpc('suscripciones_por_conciliar');
  for (const item of planes ?? []) {
    let r = 'omitido';
    if (item.accion === 'resolver') r = (await resolverOrden(item.orden, true)).r;
    else if (item.accion === 'devolver') r = (await devolver(item.id_pasarela, 'plan')) ? 'devuelto' : 'devolucion_pendiente';
    resumen[`plan_${r}`] = (resumen[`plan_${r}`] ?? 0) + 1;
  }
  const { data: vencidas } = await db.rpc('suscripciones_vencer');
  if (vencidas) resumen.planes_vencidos = Number(vencidas);
  return json({ revisados: (pendientes?.length ?? 0) + (planes?.length ?? 0), resumen });
}

// ---------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);
  const ruta = url.pathname.replace(/\/+$/, '').split('/').pop();
  try {
    if (ruta === 'retorno') return await retorno(url);
    if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
    if (ruta === 'webhook') return await webhook(req, url);
    if (ruta === 'iniciar') return await iniciar(req);
    if (ruta === 'suscribir') return await suscribir(req);
    if (ruta === 'verificar') return await verificar(req);
    if (ruta === 'conciliar') return await conciliar(req);
    return json({ error: 'Ruta no encontrada.' }, 404);
  } catch (e) {
    console.error(e);
    if (ruta === 'retorno') {
      return esPlan(url.searchParams.get('ref')) ? redirigirPlan('pendiente') : redirigir(null, 'pendiente');
    }
    return json({ error: 'Error interno. Intenta de nuevo.' }, 500);
  }
});
