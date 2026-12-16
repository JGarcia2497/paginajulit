import { useLayoutEffect, useRef, useState } from 'react';
import './ClampText.css';

/* Texto de varias líneas (respeta los saltos) recortado a unas pocas líneas,
   con "Ver más" / "Ver menos" solo si de verdad se corta. */
export default function ClampText({ text, lines = 3 }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !open) setClipped(el.scrollHeight > el.clientHeight + 1);
  }, [text, open, lines]);

  return (
    <div className="clamp">
      <p ref={ref} className={`clamp__text ${open ? '' : 'clamp__text--cut'}`} style={open ? undefined : { WebkitLineClamp: lines }}>{text}</p>
      {(clipped || open) && (
        <button type="button" className="clamp__more" onClick={() => setOpen(o => !o)} aria-expanded={open}>
          {open ? 'Ver menos' : 'Ver más'}
        </button>
      )}
    </div>
  );
}
