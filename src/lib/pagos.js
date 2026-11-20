import { supabase } from '../supabase';

// Llama a una ruta de la Edge Function "mercadopago". Siempre devuelve un objeto; { error } si algo falló.
async function pasarela(ruta, cuerpo = {}) {
  const { data, error } = await supabase.functions.invoke(`mercadopago/${ruta}`, { body: cuerpo });
  if (error) {
    console.error(error);
    return { error: 'No pudimos conectar con el servicio de pagos. Revisa tu conexión e intenta de nuevo.' };
  }
  return data ?? {};
}

// Inicia el cobro del cargo de una reserva pendiente.
// Devuelve 'redirigiendo' (el navegador se va a Mercado Pago), 'pagada' o lanza un Error con el mensaje.
export async function pagarReserva(idTransaccion) {
  const r = await pasarela('iniciar', { id_transaccion: idTransaccion });
  if (r.estado === 'pagada') return 'pagada';
  if (r.error) throw new Error(r.error);
  if (!r.url) throw new Error('No se pudo iniciar el pago. Intenta de nuevo.');
  window.location.assign(r.url); // Checkout Pro se abre con una redirección normal
  return 'redirigiendo';
}

// Inicia el pago de un plan ('plus' o 'premium').
// Devuelve 'redirigiendo', 'activada' (un pago anterior ya estaba aprobado) o lanza un Error con el mensaje.
export async function contratarPlan(plan) {
  const r = await pasarela('suscribir', { plan });
  if (r.estado === 'activada') return 'activada';
  if (r.error) throw new Error(r.error);
  if (!r.url) throw new Error('No se pudo iniciar el pago. Intenta de nuevo.');
  window.location.assign(r.url);
  return 'redirigiendo';
}

// Revisa en la pasarela un pago que quedó pendiente (por ejemplo, si se cortó la conexión al volver)
export const verificarPago = (idTransaccion) => pasarela('verificar', { id_transaccion: idTransaccion });

// Resuelve reservas vencidas, pagos de planes pendientes, vencimientos de planes y devoluciones pendientes. Es silencioso: si falla, se reintenta en la próxima visita.
export const conciliarPagos = () => pasarela('conciliar').catch(() => ({}));
