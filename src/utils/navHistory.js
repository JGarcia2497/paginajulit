/* Apoyo para el historial del navegador (ver hooks/useBrowserBack.js). */

/** Posición de la pantalla actual en el historial de la web (0 = la primera). */
export const historyIndex = () => window.history.state?.idx ?? 0;

/* Las entradas que no crea el router (la primera, o una dirección escrita a
   mano en la barra) no traen posición ni clave propia, y sin ellas no se puede
   frenar "atrás". Se les ponen antes de que el router las lea: llamar antes de
   crearlo, y conectar después con `track(router)`. */
let lastIndex = 0;
const label = (idx) => window.history.replaceState({ ...window.history.state, idx, key: crypto.randomUUID().slice(0, 8) }, '');
export function labelHistoryEntries() {
  if (!window.history.state?.key) label(historyIndex());
  lastIndex = historyIndex();
  window.addEventListener('popstate', () => { if (window.history.state?.idx == null) label(lastIndex + 1); });
}
export const trackHistory = (router) => router.subscribe(() => { lastIndex = historyIndex(); });

/* Constructores ya cerrados (guardados o descartados): se recuerda su entrada
   del historial para que "adelante" no los vuelva a abrir. */
const CLOSED = 'julit.constructoresCerrados';
const readClosed = () => {
  try { return JSON.parse(window.sessionStorage.getItem(CLOSED)) || []; } catch { return []; }
};
export const isClosedEntry = (key) => readClosed().includes(key);
export function markClosedEntry(key) {
  try { window.sessionStorage.setItem(CLOSED, JSON.stringify([...readClosed(), key].slice(-50))); } catch { /* sin almacenamiento, no pasa nada */ }
}

// Salidas ya confirmadas: no se vuelve a preguntar por los cambios sin guardar.
let confirmed = false;
export function confirmNextExit() {
  confirmed = true;
  setTimeout(() => { confirmed = false; }, 1000);
}
export function takeConfirmedExit() {
  const was = confirmed;
  confirmed = false;
  return was;
}
