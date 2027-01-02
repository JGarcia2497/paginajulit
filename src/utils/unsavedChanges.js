import { useCallback, useEffect, useRef } from 'react';

/*
 * Aviso de cambios sin guardar en los constructores (entrenamientos y
 * programas): salir de él por cualquier camino lo desmonta y se pierde lo hecho.
 *
 * - El propio constructor usa confirmLeave() en su botón "Salir".
 * - Cualquier cambio de ruta (menú, atrás y adelante del navegador) pasa por
 *   useBrowserBack, que llama a confirmDiscardUnsaved(). Cerrar sesión, también.
 * - Cerrar o recargar la pestaña del navegador lo cubre "beforeunload".
 */

// Solo hay un constructor abierto a la vez: basta con un registro único.
let activeCheck = null;

/** true si se puede salir (no hay cambios o el usuario acepta descartarlos). */
export function confirmDiscardUnsaved() {
  const message = activeCheck ? activeCheck() : null;
  if (!message) return true;
  return window.confirm(message);
}

/**
 * Registra el aviso mientras el componente está montado.
 * @param {boolean} isDirty  Hay cambios respecto a lo cargado al abrir.
 * @param {string} message   Texto de la confirmación.
 * @returns {() => boolean}  confirmLeave: true si se puede salir.
 */
export function useUnsavedChangesGuard(isDirty, message) {
  const stateRef = useRef({ isDirty, message });
  useEffect(() => {
    stateRef.current = { isDirty, message };
  }, [isDirty, message]);

  useEffect(() => {
    const check = () => (stateRef.current.isDirty ? stateRef.current.message : null);
    activeCheck = check;
    return () => {
      if (activeCheck === check) activeCheck = null;
    };
  }, []);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = ''; // Necesario en algunos navegadores para mostrar el aviso.
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  return useCallback(
    () => !stateRef.current.isDirty || window.confirm(stateRef.current.message),
    []
  );
}
