import { useLayoutEffect, useState } from 'react';

/* Distancia de un elemento de la ficha al borde de arriba de la página, para
   que la pestaña llegue justo al final de la pantalla. Con offsetTop: la
   animación de entrada mueve la caja y engañaría a getBoundingClientRect. */
export function usePageTop(ref) {
  const [top, setTop] = useState(152);
  useLayoutEffect(() => {
    const measure = () => {
      if (!ref.current) return;
      let y = 0;
      for (let e = ref.current; e; e = e.offsetParent) y += e.offsetTop;
      setTop(y);
    };
    measure();
    const ro = new ResizeObserver(measure);
    document.querySelectorAll('.cm__detail > *, .cm__detail-tabs').forEach(e => ro.observe(e));
    return () => ro.disconnect();
  }, [ref]);
  return top;
}
