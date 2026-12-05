// Verificación en dos pasos (TOTP) sobre el MFA nativo de Supabase Auth.
//
// Cómo funciona el flujo, para quien lea esto después:
//
//  1. Inscripción (enrolar): se crea un "factor" y Supabase devuelve un QR.
//     El factor queda 'unverified' hasta que la persona escribe un código
//     correcto; recién entonces pasa a 'verified' y protege la cuenta.
//  2. Ingreso: signInWithPassword deja la sesión en nivel aal1. Si la cuenta
//     tiene un factor verificado, el nivel que *puede* alcanzar (nextLevel)
//     es aal2, y hay que superar un desafío para llegar ahí.
//  3. Desafío: challenge() genera un id, verify() lo cierra con el código de
//     6 dígitos. Al verificar, la sesión sube a aal2.
//
// Ojo: una sesión en aal1 con nextLevel aal2 es una sesión a medio autenticar.
// No basta con que exista usuario; hay que revisar el nivel (ver AuthContext).

import { supabase } from '../supabase';

export const NOMBRE_FACTOR = 'Aplicación de autenticación';

// Nivel de autenticación actual y alcanzable.
// Devuelve { actual, alcanzable, pendiente, activo }.
export async function nivelAuth() {
  const sinDatos = { actual: null, alcanzable: null, pendiente: false, activo: false };
  // Algunas fallas (token corrupto, por ejemplo) se lanzan en vez de devolverse.
  // Si no se atrapan, quien espera esta promesa nunca termina de cargar.
  let data, error;
  try {
    ({ data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel());
  } catch {
    return sinDatos;
  }
  if (error || !data) return sinDatos;
  const { currentLevel: actual, nextLevel: alcanzable } = data;
  return {
    actual,
    alcanzable,
    // Falta superar el segundo factor en esta sesión
    pendiente: actual === 'aal1' && alcanzable === 'aal2',
    // La cuenta tiene el segundo factor activo (ya superado en esta sesión)
    activo: actual === 'aal2',
  };
}

// Factores TOTP de la cuenta. Los 'unverified' son inscripciones a medio terminar.
export async function listarFactores() {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  const todos = data?.all ?? [];
  return {
    verificados: todos.filter((f) => f.factor_type === 'totp' && f.status === 'verified'),
    sinVerificar: todos.filter((f) => f.factor_type === 'totp' && f.status === 'unverified'),
  };
}

// Inicia una inscripción. Devuelve { id, qr, secreto }.
// El QR viene como SVG en un data URI, así que no hace falta ninguna librería.
export async function inscribir() {
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `${NOMBRE_FACTOR} · ${new Date().toLocaleDateString('es-CL')}`,
  });
  if (error) throw error;
  return { id: data.id, qr: data.totp.qr_code, secreto: data.totp.secret };
}

// Verifica un código de 6 dígitos contra un factor. Sirve tanto para cerrar
// una inscripción como para superar el desafío al ingresar.
export async function verificar(idFactor, codigo) {
  const { data: desafio, error: errDesafio } = await supabase.auth.mfa.challenge({ factorId: idFactor });
  if (errDesafio) throw errDesafio;
  const { error } = await supabase.auth.mfa.verify({
    factorId: idFactor,
    challengeId: desafio.id,
    code: codigo.replace(/\s/g, ''),
  });
  if (error) throw error;
}

// Quita un factor. Si es el último verificado, la cuenta vuelve a un solo paso.
export async function quitar(idFactor) {
  const { error } = await supabase.auth.mfa.unenroll({ factorId: idFactor });
  if (error) throw error;
}

// Limpia inscripciones a medio terminar (la persona abrió el QR y se fue).
// Si no se limpian, se acumulan factores 'unverified' en la cuenta.
export async function limpiarSinVerificar() {
  const { sinVerificar } = await listarFactores();
  await Promise.all(sinVerificar.map((f) => supabase.auth.mfa.unenroll({ factorId: f.id }).catch(() => null)));
}
