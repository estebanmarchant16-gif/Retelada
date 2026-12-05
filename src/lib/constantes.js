// Catálogos y reglas de negocio de Retelada.
// Mantener alineado con supabase/01_esquema.sql.

export const CENTRO_PILOTO = { lat: -33.5833, lng: -70.6328 }; // La Pintana
export const COMUNA_PILOTO = 'La Pintana';
export const TERMINOS_VERSION = '1.0';
// Correo al que llegan consultas, solicitudes de eliminación de cuenta (RNF-08) y
// pedidos de ayuda con la verificación en dos pasos. Es una cuenta del proyecto,
// no personal. Si se compra el dominio, contacto@retelada.cl puede reenviar aquí
// con Cloudflare Email Routing y basta cambiar este valor.
export const CONTACTO_EMAIL = 'retelada@gmail.com';
export const HORAS_VIGENCIA = 72; // RNF-01

export const TIPOS_ACTOR = {
  comprador: [
    ['taller', 'Taller'],
    ['recolector', 'Recolector'],
    ['feria', 'Feria'],
    ['almacen_comercio', 'Almacén o comercio'],
    ['persona', 'Persona'],
  ],
  vendedor: [
    ['vecino', 'Vecino'],
    ['almacen_comercio', 'Almacén o comercio'],
    ['recolector', 'Recolector'],
    ['taller', 'Taller'],
    ['importador', 'Importador'],
  ],
};

export const FORMATOS = {
  fardo: 'Fardo sellado',
  por_kilo: 'Por kilo',
  clasificado: 'Clasificado',
};

// RF-03: umbral de peso por formato (tabla umbral_formato)
export const UMBRALES = {
  fardo: { min: 20, max: 60 },
  por_kilo: { min: 5, max: null },
  clasificado: { min: 5, max: null },
};

export const TIPOS_TEXTIL = {
  ropa_adulto: 'Ropa adulto',
  ropa_infantil: 'Ropa infantil',
  mezclilla: 'Mezclilla',
  retazos: 'Retazos y tela de corte',
  blancos_hogar: 'Blancos y hogar',
  mixto: 'Mixto',
};

export const CALIDADES = {
  crema: 'Crema',
  primera: 'Primera',
  segunda: 'Segunda',
};

export const ORIGENES = {
  importacion: 'Importación (fardo)',
  donacion: 'Donación',
  excedente_confeccion: 'Excedente de confección',
  recoleccion: 'Recolección',
  familiar_sin_documentar: 'Ropa familiar, sin documento',
};

export const TEMPORADAS = {
  verano: 'Verano',
  invierno: 'Invierno',
  todo_el_anio: 'Todo el año',
};

export const TALLAS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Infantil'];

export const ESTADOS_PUBLICACION = {
  en_revision: 'En revisión',
  publicada: 'Publicada',
  reservada: 'Reservada',
  pausada: 'Pausada',
  rechazada: 'Rechazada',
  caducada: 'Caducada',
  vendida: 'Vendida',
  eliminada: 'Retirada',
};

export const ESTADOS_TRANSACCION = {
  pendiente_pago: 'Pendiente de pago',
  reservada: 'Reservada',
  concretada: 'Retirada',
  no_concretada: 'No concretada',
  cancelada: 'Cancelada',
  expirada: 'Expirada',
};

export const MOTIVOS_RECLAMO = {
  no_entregado: 'No me entregaron el lote',
  peso_no_coincide: 'El peso no coincide',
  calidad_no_coincide: 'La calidad no coincide',
  contenido_no_coincide: 'El contenido no coincide',
  otro: 'Otro motivo',
};

export const ESTADOS_RECLAMO = {
  ingresado: 'Ingresado',
  en_revision: 'En revisión',
  acogido: 'Acogido',
  rechazado: 'Rechazado',
};

// RN-07: cargo de servicio = 4 % del valor del lote, mínimo $1.500 y tope $5.000,
// pagado por el comprador al reservar. Debe coincidir con calcular_comision() en la base de datos.
export const CARGO = { tasa: 0.04, minimo: 1500, tope: 5000 };
export function calcularCargo(montoLote) {
  return Math.min(CARGO.tope, Math.max(CARGO.minimo, Math.round(montoLote * CARGO.tasa)));
}

export function validarPeso(formato, pesoKg) {
  const u = UMBRALES[formato];
  if (!u) return 'Formato no válido';
  if (!(pesoKg >= u.min)) return `El mínimo para ${FORMATOS[formato].toLowerCase()} es ${u.min} kg`;
  if (u.max !== null && pesoKg > u.max) return `El máximo para ${FORMATOS[formato].toLowerCase()} es ${u.max} kg`;
  return null;
}

export const clp = (n) =>
  new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(n ?? 0);

// Distancia en metros (haversine)
export function distanciaM(a, b) {
  const R = 6371000;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const formatoDistancia = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

// Fecha ISO (timestamptz) a texto legible
export function fecha(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' });
}

export function estaVigente(pub) {
  if (pub.estado !== 'publicada') return false;
  return !pub.caduca_en || Date.parse(pub.caduca_en) > Date.now();
}

// Iniciales para el avatar: primera letra de las dos primeras palabras del nombre
export function iniciales(nombre) {
  const partes = (nombre ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return partes
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}
