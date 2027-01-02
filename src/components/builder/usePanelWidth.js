import { useEffect, useState } from 'react';
import { useStoredState } from '../../hooks/useStoredState';

const MIN = 260;
const MAX = 520;
const RESIZER = 7;
// Lo que necesita la parte derecha para una fila completa con el nombre.
const MAIN_MIN = 880;

/* Ancho del panel de ejercicios de los constructores (sesiones y ciclos):
   se recuerda en el navegador, pero nunca deja a la derecha menos de
   MAIN_MIN. El tope se recalcula al cambiar la ventana o el zoom; lo guardado
   no se toca, así que vuelve al ensanchar. */
export function usePanelWidth(gridRef) {
  const [stored, setWidth] = useStoredState('julit.constructor.anchoEjercicios', 300);
  const [space, setSpace] = useState(() => window.innerWidth);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return undefined;
    const ro = new ResizeObserver(() => setSpace(grid.clientWidth));
    ro.observe(grid);
    return () => ro.disconnect();
  }, [gridRef]);

  const max = Math.round(Math.min(MAX, Math.max(MIN, space - RESIZER - MAIN_MIN)));
  return { width: Math.min(max, Math.max(MIN, Number(stored) || 300)), min: MIN, max, setWidth };
}
