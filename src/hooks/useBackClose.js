import { useEffect, useRef } from 'react';
import { registerWindow, unregisterWindow } from '../utils/backWindows';

/* Mientras `active`, el botón atrás del navegador llama a `onClose` en vez de
   cambiar de pantalla. Solo para ventanas sin fondo oscuro (menús flotantes,
   formularios a pantalla completa): las demás ya lo hacen con overlayCloseProps. */
export function useBackClose(onClose, active = true) {
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    if (!active) return undefined;
    const win = {};
    registerWindow(win, () => closeRef.current());
    return () => unregisterWindow(win);
  }, [active]);
}
