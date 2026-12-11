import { useRef } from 'react';
import './PanelResizer.css';

/* Tirador vertical entre dos paneles. Se arrastra con el ratón (o el dedo)
   y, con el foco puesto, se mueve con las flechas (Mayús = pasos largos,
   Inicio/Fin = mínimo/máximo). `value` es el ancho en px del panel izquierdo,
   medido desde el borde izquierdo de `containerRef`.
   Componente común: lo usan el constructor de sesiones y la ventana de
   Añadir/editar ejercicio (cada uno guarda su ancho con su propia clave). */
export default function PanelResizer({ value, min, max, onChange, containerRef, label, className = '' }) {
  const dragging = useRef(false);
  const clamp = (n) => Math.round(Math.min(max, Math.max(min, n)));

  const widthFromPointer = (clientX) => {
    const box = containerRef?.current?.getBoundingClientRect();
    return clamp(clientX - (box ? box.left : 0));
  };

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    dragging.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    document.body.classList.add('is-resizing');
  };
  const onPointerMove = (e) => {
    if (!dragging.current) return;
    onChange(widthFromPointer(e.clientX));
  };
  const stop = (e) => {
    if (!dragging.current) return;
    dragging.current = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    document.body.classList.remove('is-resizing');
  };

  const onKeyDown = (e) => {
    const step = e.shiftKey ? 48 : 16;
    let next = null;
    if (e.key === 'ArrowLeft') next = value - step;
    else if (e.key === 'ArrowRight') next = value + step;
    else if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    if (next === null) return;
    e.preventDefault();
    onChange(clamp(next));
  };

  return (
    <div
      className={`panel-resizer bld__resizer ${className}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title="Arrastra para cambiar el ancho"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onKeyDown={onKeyDown}
    />
  );
}
