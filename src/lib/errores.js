// Traduce los errores de Supabase (Auth, base de datos y Storage) a mensajes en español.
const AUTH = [
  ['Invalid login credentials', 'Correo o contraseña incorrectos.'],
  ['Email not confirmed', 'Debes confirmar tu correo antes de ingresar. Revisa tu bandeja de entrada.'],
  ['User already registered', 'Ya existe una cuenta con ese correo.'],
  ['Password should be', 'La contraseña debe tener al menos 8 caracteres.'],
  ['rate limit', 'Demasiados intentos o correos enviados. Espera unos minutos.'],
  ['Unable to validate email', 'El correo no es válido.'],
  ['Failed to fetch', 'Sin conexión con el servidor. Revisa tu internet.'],
];

export function mensajeError(err) {
  console.error(err);
  const texto = err?.message ?? '';
  const auth = AUTH.find(([clave]) => texto.toLowerCase().includes(clave.toLowerCase()));
  if (auth) return auth[1];

  // Mensajes escritos por nosotros en las funciones SQL (ya vienen en español)
  if (['42501', '23514', 'P0001'].includes(err?.code) && !texto.startsWith('new row')) return texto;
  if (err?.code === '42501') return 'No tienes permiso para esta acción.';
  if (texto.includes('mime type') || texto.includes('exceeded the maximum')) {
    return 'Archivo no permitido: usa imágenes JPG, PNG o WebP (o PDF para el respaldo) dentro del tamaño máximo.';
  }
  return 'Ocurrió un error inesperado. Intenta de nuevo.';
}
