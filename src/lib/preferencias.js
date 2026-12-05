import { useSyncExternalStore } from 'react';

// Preferencias de lectura: tema (claro / oscuro) y tamaño de letra.
// Se guardan en el navegador y se aplican como atributos de <html>;
// index.html las aplica antes de dibujar la página para que no parpadee.
//
// El estado vive en este módulo y no en cada componente: así los botones de la
// cabecera y la sección Apariencia de Mi cuenta muestran siempre lo mismo.

export const LETRAS = ['normal', 'grande', 'muy-grande'];
export const NOMBRE_LETRA = { normal: 'Normal', grande: 'Grande', 'muy-grande': 'Muy grande' };
const CLAVE_TEMA = 'retelada.tema';
const CLAVE_LETRA = 'retelada.letra';

function leer(clave) {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null; // navegación privada o almacenamiento bloqueado
  }
}
function guardar(clave, valor) {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    /* la preferencia vale solo para esta visita */
  }
}

function temaInicial() {
  const guardado = leer(CLAVE_TEMA);
  if (guardado === 'claro' || guardado === 'oscuro') return guardado;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro';
}
function letraInicial() {
  const guardada = leer(CLAVE_LETRA);
  return LETRAS.includes(guardada) ? guardada : 'normal';
}

let estado = { tema: temaInicial(), letra: letraInicial() };
const oyentes = new Set();

function fijar(cambios) {
  estado = { ...estado, ...cambios };
  document.documentElement.dataset.tema = estado.tema;
  document.documentElement.dataset.letra = estado.letra;
  oyentes.forEach((o) => o());
}

const suscribir = (o) => {
  oyentes.add(o);
  return () => oyentes.delete(o);
};
const leerEstado = () => estado;

export function fijarTema(tema) {
  guardar(CLAVE_TEMA, tema);
  fijar({ tema });
}
export function fijarLetra(letra) {
  guardar(CLAVE_LETRA, letra);
  fijar({ letra });
}

export function usePreferencias() {
  const { tema, letra } = useSyncExternalStore(suscribir, leerEstado);
  const i = LETRAS.indexOf(letra);
  return {
    tema,
    letra,
    fijarTema,
    fijarLetra,
    alternarTema: () => fijarTema(tema === 'oscuro' ? 'claro' : 'oscuro'),
    cambiarLetra: (paso) => fijarLetra(LETRAS[Math.min(LETRAS.length - 1, Math.max(0, i + paso))]),
    letraMinima: i === 0,
    letraMaxima: i === LETRAS.length - 1,
  };
}
