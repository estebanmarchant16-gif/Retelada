import { clp } from './constantes';

// Planes de comprador (v0.6). El catálogo (precios y beneficios) vive en la tabla "plan" y lo edita
// el administrador; aquí solo se traduce a texto. Las reglas se hacen cumplir en la base de datos.
export const ORDEN_PLAN = { free: 1, plus: 2, premium: 3 };

export const km = (m) => `${(m / 1000).toLocaleString('es-CL', { maximumFractionDigits: 1 })} km`;

export function precioPlan(p) {
  if (p.codigo === 'free') return 'Gratis';
  if (p.precio_mensual == null) return 'Precio por definir';
  return `${clp(p.precio_mensual)} / ${p.duracion_dias} días`;
}

// Lista de beneficios: [texto, incluido]
export function beneficios(p) {
  return [
    [`Búsqueda en el mapa hasta ${km(p.radio_max_m)}`, true],
    [`${p.reservas_simultaneas} ${p.reservas_simultaneas === 1 ? 'reserva' : 'reservas'} a la vez`, true],
    [
      p.espera_nuevos_h === 0
        ? 'Ves y reservas los lotes nuevos apenas se publican'
        : `Ves los lotes nuevos ${p.espera_nuevos_h} h después de publicados`,
      true,
    ],
    ['Precio de referencia de mercado en cada lote', p.ve_precio_referencia],
    [
      p.prioridad_reclamos >= 2
        ? 'Atención prioritaria de reclamos'
        : p.prioridad_reclamos === 1
          ? 'Reclamos con prioridad'
          : 'Reclamos en orden de llegada',
      true,
    ],
    [p.insignia ? `Insignia "Comprador ${p.nombre}" visible para los vendedores` : 'Insignia de comprador visible para los vendedores', p.insignia],
  ];
}

// Fecha sin hora (vencimientos de planes)
export const dia = (iso) => (iso ? new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');

export const esPago = (codigo) => codigo === 'plus' || codigo === 'premium';
