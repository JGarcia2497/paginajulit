import { useRef, useState } from 'react';

/* Selección múltiple de las listas de Entrenamientos (Sesiones, Ciclos y
   Programas), igual en lista y en tarjetas:
   - `rowProps(id)` va en la fila o tarjeta: pulsar en cualquier punto que no
     sea un botón la marca o la desmarca (abrir es cosa del nombre).
   - `checkProps(id)` va en la casilla (ratón, Espacio y lectores de pantalla).
   - Mayús + clic marca el tramo desde la última pulsada.
   `visible`: los elementos a la vista, en su orden (para el tramo). */
export function useRowSelection() {
  const [selectedIds, setSelectedIds] = useState([]);
  const lastId = useRef(null);

  const toggle = (id, shift, visible) => {
    const ids = visible.map(x => x.id);
    const from = ids.indexOf(lastId.current);
    const to = ids.indexOf(id);
    if (shift && from >= 0 && to >= 0 && from !== to) {
      const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
      setSelectedIds(prev => [...new Set([...prev, ...range])]);
    } else {
      setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    }
    lastId.current = id;
  };

  const bind = (visible) => ({
    rowProps: (id) => ({
      // Con Mayús el navegador seleccionaría el texto entre las dos filas.
      onMouseDown: (e) => { if (e.shiftKey) e.preventDefault(); },
      onClick: (e) => { if (!e.target.closest('button, a, input, select, label')) toggle(id, e.shiftKey, visible); },
    }),
    checkProps: (id) => ({
      checked: selectedIds.includes(id),
      onChange: (e) => toggle(id, !!e.nativeEvent.shiftKey, visible),
    }),
  });

  return { selectedIds, setSelectedIds, bind };
}
