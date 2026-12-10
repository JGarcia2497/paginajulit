import { useEffect, useState } from 'react';

/* useState que se recuerda en este navegador (localStorage). Solo para
   preferencias de vista (vista en rejilla o filas, grupos abiertos...): nada
   de datos. Si localStorage no está disponible, funciona como useState. */
export function useStoredState(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? initial : JSON.parse(raw);
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Navegación privada o almacenamiento lleno: no pasa nada.
    }
  }, [key, value]);

  return [value, setValue];
}
