import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

const PREFIX = 'julit.vista.';

/* useState para filtros, búsquedas y similares: se recuerda mientras dure la
   pestaña del navegador, para que al volver a una lista siga como estaba.
   Con `perEntry` solo se recupera con atrás y adelante (entrando de nuevo se
   empieza de cero): para la fecha de un calendario. */
export function useViewState(name, initial, { perEntry = false } = {}) {
  const { key } = useLocation();
  const id = `${PREFIX}${name}${perEntry ? `@${key}` : ''}`;
  const [value, setValue] = useState(() => {
    try {
      const raw = window.sessionStorage.getItem(id);
      return raw === null ? initial : JSON.parse(raw);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try { window.sessionStorage.setItem(id, JSON.stringify(value)); } catch { /* sin almacenamiento, funciona como useState */ }
  }, [id, value]);
  return [value, setValue];
}

/** Olvida todo lo recordado (al cerrar sesión). */
export function clearViewState() {
  try {
    Object.keys(window.sessionStorage).filter(k => k.startsWith(PREFIX)).forEach(k => window.sessionStorage.removeItem(k));
  } catch { /* nada que limpiar */ }
}
