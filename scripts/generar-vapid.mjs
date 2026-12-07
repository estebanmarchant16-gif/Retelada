// Genera el par de claves VAPID que identifica a Retelada ante los servicios
// push de los navegadores (RFC 8292).
//
//   node scripts/generar-vapid.mjs
//
// Imprime dos valores:
//   VAPID_KEYS              → secreto de la Edge Function. Contiene la clave
//                             privada: no se versiona ni se comparte.
//   VITE_VAPID_PUBLIC_KEY   → variable de compilación del sitio. Es pública y
//                             viaja al navegador; no sirve para firmar.
//
// Las claves se generan en tu propio equipo: la privada no pasa por ningún
// servicio de terceros. Si alguna vez la rotas, todos los navegadores suscritos
// dejan de recibir avisos hasta que se vuelvan a suscribir.

import { webcrypto } from 'node:crypto';

const { subtle } = webcrypto;

// P-256 (prime256v1) con ECDSA: es la curva que exige el protocolo Web Push
const par = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);

const privadaJwk = await subtle.exportKey('jwk', par.privateKey);
const publicaJwk = await subtle.exportKey('jwk', par.publicKey);

// La clave que espera el navegador es el punto público sin comprimir (65 bytes:
// 0x04 seguido de las coordenadas X e Y), en base64url.
const bytes = (b64url) => Buffer.from(b64url.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const publicaCruda = Buffer.concat([Buffer.from([4]), bytes(publicaJwk.x), bytes(publicaJwk.y)]);
const applicationServerKey = publicaCruda.toString('base64url');

const vapidKeys = JSON.stringify({ privateKey: privadaJwk, publicKey: publicaJwk });

console.log('\n── VAPID_KEYS ───────────────────────────────────────────────');
console.log('Pégalo como secreto de la Edge Function (Edge Functions → Secrets).');
console.log('Contiene la clave privada: no lo subas al repositorio.\n');
console.log(vapidKeys);

console.log('\n── VITE_VAPID_PUBLIC_KEY ────────────────────────────────────');
console.log('Pégalo como variable de entorno del sitio en Cloudflare Pages');
console.log('y en tu archivo .env local.\n');
console.log(applicationServerKey);
console.log('');
