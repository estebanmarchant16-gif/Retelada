// Traduce los errores de Supabase (Auth, base de datos y Storage) a mensajes en español.
const AUTH = [
  ['Invalid login credentials', 'Correo o contraseña incorrectos.'],
  ['Email not confirmed', 'Debes confirmar tu correo antes de ingresar. Revisa tu bandeja de entrada.'],
  ['User already registered', 'Ya existe una cuenta con ese correo.'],
  ['Password should be', 'La contraseña debe tener al menos 8 caracteres.'],
  ['rate limit', 'Demasiados intentos o correos enviados. Espera unos minutos.'],
  ['Unable to validate email', 'El correo no es válido.'],
  ['Failed to fetch', 'Sin conexión con el servidor. Revisa tu internet.'],
  // Cambio de contraseña
  ['New password should be different', 'La contraseña nueva debe ser distinta de la actual.'],
  ['same_password', 'La contraseña nueva debe ser distinta de la actual.'],
  ['reauthentication', 'Por seguridad, vuelve a ingresar y repite el cambio de contraseña.'],
  ['weak_password', 'Esa contraseña es muy fácil de adivinar. Prueba con una más larga o con más variedad.'],
  // Captcha (Turnstile)
  ['captcha protection', 'No pudimos verificar que eres una persona. Recarga la página e intenta de nuevo.'],
  ['captcha verification process failed', 'No pudimos verificar que eres una persona. Recarga la página e intenta de nuevo.'],
  // Verificación en dos pasos (TOTP)
  ['Invalid TOTP code', 'El código no es correcto. Revisa que sea el actual: cambia cada 30 segundos.'],
  ['invalid totp', 'El código no es correcto. Revisa que sea el actual: cambia cada 30 segundos.'],
  ['totp code', 'El código no es correcto. Revisa que sea el actual: cambia cada 30 segundos.'],
  ['Challenge has expired', 'El código venció. Pide uno nuevo a la aplicación e intenta otra vez.'],
  ['MFA factor with the friendly name', 'Ya tienes una inscripción a medio terminar. Cancélala y vuelve a empezar.'],
  ['AAL2 required', 'Necesitas completar la verificación en dos pasos para hacer esto.'],
  ['MFA enrollment is disabled', 'La verificación en dos pasos no está habilitada en el servidor. Avísanos.'],
  ['factor not found', 'No encontramos ese método de verificación. Vuelve a cargar la página.'],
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
