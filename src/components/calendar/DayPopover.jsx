import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { formatLongDay } from '../today/todayUtils';

const WIDTH = 280;
const MARGIN = 8;

/* Día entero, abierto desde "+N más" del calendario: todas sus sesiones.
   Se cierra con Escape, con la X o al pulsar fuera. */
export default function DayPopover({ day, rect, holiday, onClose, children }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: -9999, top: -9999 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(WIDTH, vw - MARGIN * 2);
    const h = el.offsetHeight;
    let left = rect ? rect.left : (vw - w) / 2;
    if (left + w > vw - MARGIN) left = vw - w - MARGIN;
    left = Math.max(MARGIN, left);
    let top = rect ? rect.bottom + 4 : (vh - h) / 2;
    if (top + h > vh - MARGIN) top = Math.max(MARGIN, (rect ? rect.top : vh) - h - 4);
    setPos({ left, top, width: w });
  }, [rect, day]);

  useEffect(() => {
    ref.current?.querySelector('.tcal__chip')?.focus();
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const onDown = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [onClose]);

  return createPortal(
    <div ref={ref} className="tday" role="dialog" aria-label={formatLongDay(day)} style={pos}>
      <div className="tday__head">
        <span className="tday__title">
          {formatLongDay(day)}
          {holiday && <span className="tday__holiday">Festivo: {holiday.name}</span>}
        </span>
        <button type="button" className="tday__close" onClick={onClose} aria-label="Cerrar">
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
      <div className="tday__body">{children}</div>
    </div>,
    document.body,
  );
}
