import { useEffect, useRef, useState } from 'react';
import './ScrollShadow.css';

/* Zona con scroll vertical propio y una sombra suave abajo cuando queda más
   por ver (calendario de Hoy y Agenda, tarjetas de Hoy).
   - className: contenedor (el que lleva la sombra; da el alto).
   - innerClassName: lo que hace scroll. */
export default function ScrollShadow({ className = '', innerClassName = '', innerStyle, children }) {
  const ref = useRef(null);
  const [more, setMore] = useState(false);

  // Sin dependencias a propósito: los hijos cambian (filas, carga...) y hay
  // que volver a medirlos y observarlos. Solo repinta si cambia `more`.
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const check = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 2);
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    return () => { el.removeEventListener('scroll', check); ro.disconnect(); };
  });

  return (
    <div className={`sshadow ${more ? 'sshadow--more' : ''} ${className}`}>
      <div ref={ref} className={`sshadow__scroll ${innerClassName}`} style={innerStyle}>{children}</div>
    </div>
  );
}
