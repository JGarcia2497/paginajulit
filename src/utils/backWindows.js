/* Ventanas abiertas ahora mismo, para que el botón atrás del navegador cierre
   la de encima en vez de cambiar de pantalla (ver hooks/useBrowserBack.js).
   Las ventanas con fondo oscuro se apuntan solas con overlayCloseProps(); las
   demás, con el hook useBackClose(). */
const open = new Map();     // ventana → cómo se cierra
const order = new WeakMap(); // ventana → orden en que se abrió
const listeners = new Set();
let count = 0;

export function registerWindow(win, close) {
  const isNew = !order.has(win);
  if (isNew) order.set(win, ++count);
  open.set(win, close);
  if (isNew) listeners.forEach(fn => fn());
}

export const unregisterWindow = (win) => { open.delete(win); };

/** Cómo cerrar la ventana de encima, o null si no hay ninguna abierta. */
export function topWindowClose() {
  let top = null;
  for (const win of open.keys()) if (!top || order.get(win) > order.get(top)) top = win;
  return top ? open.get(top) : null;
}

/** Avisa cada vez que se abre una ventana nueva. */
export function onWindowOpen(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
