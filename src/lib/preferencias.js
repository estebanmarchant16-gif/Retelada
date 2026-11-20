import { useCallback, useEffect, useState } from 'react';

// Preferencias de lectura: tema (claro / oscuro) y tamaño de letra.
// Se guardan en el navegador y se aplican como atributos de <html>;
// index.html las aplica antes de dibujar la página para que no parpadee.

export const LETRAS = ['normal', 'grande', 'muy-grande'];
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

export function usePreferencias() {
  const [tema, setTema] = useState(temaInicial);
  const [letra, setLetra] = useState(letraInicial);

  useEffect(() => {
    document.documentElement.dataset.tema = tema;
  }, [tema]);
  useEffect(() => {
    document.documentElement.dataset.letra = letra;
  }, [letra]);

  const alternarTema = useCallback(() => {
    setTema((t) => {
      const nuevo = t === 'oscuro' ? 'claro' : 'oscuro';
      guardar(CLAVE_TEMA, nuevo);
      return nuevo;
    });
  }, []);

  const cambiarLetra = useCallback((paso) => {
    setLetra((l) => {
      const i = Math.min(LETRAS.length - 1, Math.max(0, LETRAS.indexOf(l) + paso));
      guardar(CLAVE_LETRA, LETRAS[i]);
      return LETRAS[i];
    });
  }, []);

  return {
    tema,
    letra,
    alternarTema,
    cambiarLetra,
    letraMinima: letra === LETRAS[0],
    letraMaxima: letra === LETRAS[LETRAS.length - 1],
  };
}
