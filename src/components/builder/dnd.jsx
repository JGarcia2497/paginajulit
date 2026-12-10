import { MouseSensor, TouchSensor, useDraggable, useDroppable, pointerWithin, closestCenter } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

/* Arrastrar y soltar del constructor (con @dnd-kit).
   - Un ejercicio o un bloque se coge por cualquier parte de su tarjeta. Solo
     los campos de texto, números y desplegables no inician un arrastre, para
     poder escribir y seleccionar texto con normalidad.
   - Ratón: empieza al mover 6 px (un clic sigue siendo un clic).
   - Táctil: hay que mantener pulsado 200 ms, así deslizar el dedo sigue
     haciendo scroll.
   Los botones ▲▼ siguen siendo la forma de reordenar con teclado. */

const NO_DRAG = 'input, textarea, select, [contenteditable="true"], [data-no-dnd]';
const startsOnField = (target) => !!target?.closest?.(NO_DRAG);

export class FieldSafeMouseSensor extends MouseSensor {
  static activators = [{
    eventName: 'onMouseDown',
    handler: ({ nativeEvent: e }) => e.button === 0 && !startsOnField(e.target),
  }];
}

export class FieldSafeTouchSensor extends TouchSensor {
  static activators = [{
    eventName: 'onTouchStart',
    handler: ({ nativeEvent: e }) => !startsOnField(e.target),
  }];
}

export const MOUSE_OPTIONS = { activationConstraint: { distance: 6 } };
export const TOUCH_OPTIONS = { activationConstraint: { delay: 200, tolerance: 8 } };

/* Transición corta al desplazarse los demás (null = sin animación, para
   quien tiene activado "reducir movimiento"). */
export const sortTransition = (reduceMotion) => (
  reduceMotion ? null : { duration: 180, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' }
);

/* Dónde va a caer lo que se arrastra:
   - Un bloque: solo cuenta otro bloque (el más cercano).
   - Un ejercicio (de un bloque o de la librería): el ejercicio que hay bajo
     el puntero; si no hay ninguno, el bloque bajo el puntero (al final de
     su lista). Fuera de los bloques no hay destino. */
export function builderCollision(args) {
  const type = args.active.data.current?.type;
  const of = (t) => args.droppableContainers.filter(c => c.data.current?.type === t);

  if (type === 'block') {
    return closestCenter({ ...args, droppableContainers: of('block') });
  }

  const overExercise = pointerWithin({ ...args, droppableContainers: of('exercise') });
  if (overExercise.length > 0) return overExercise;
  const overList = pointerWithin({ ...args, droppableContainers: of('container') });
  if (overList.length > 0) return overList;
  // Sobre la cabecera o la descripción del bloque: cuenta como su lista.
  const overBlock = pointerWithin({ ...args, droppableContainers: of('block') });
  if (overBlock.length > 0) {
    const blockId = overBlock[0].data?.droppableContainer?.data.current?.blockId;
    const list = of('container').find(c => c.data.current?.blockId === blockId);
    if (list) return [{ id: list.id, data: { droppableContainer: list, value: 0 } }];
  }
  // En el hueco entre dos bloques: la lista más cercana, para que el hueco
  // no desaparezca al pasar de un bloque a otro.
  if (pointerWithin({ ...args, droppableContainers: of('column') }).length > 0) {
    return closestCenter({ ...args, droppableContainers: of('container') });
  }
  return [];
}

/* Envolturas con "render prop" para poder usar los hooks dentro de un map. */
export function SortableBox({ id, data, reduceMotion, children }) {
  const s = useSortable({
    id,
    data,
    // Animar también cuando cambia el orden por un movimiento entre bloques
    // o al soltar, no solo mientras se ordena dentro de la misma lista.
    animateLayoutChanges: () => !reduceMotion,
    transition: sortTransition(reduceMotion),
  });
  const style = {
    transform: CSS.Translate.toString(s.transform),
    transition: s.transition || undefined,
  };
  return children({ setNodeRef: s.setNodeRef, listeners: s.listeners, isDragging: s.isDragging, style });
}

export function DropList({ id, data, children }) {
  const { setNodeRef, isOver } = useDroppable({ id, data });
  return children({ setNodeRef, isOver });
}

export function LibraryDraggable({ id, data, children }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id, data });
  return children({ setNodeRef, listeners, isDragging });
}
