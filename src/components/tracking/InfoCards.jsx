import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { createFocusTrap } from '../../utils/focusTrap';
import { overlayCloseProps } from '../../utils/overlayClose';
import { describeGoal } from '../../utils/goals';
import '../assign/WorkoutAssignmentModal.css';
import '../goals/goals.css';

/* Tarjeta de alto fijo (102 px) de la fila de arriba de Seguimiento. Lo que no
   cabe se corta y "Ver más" (en la cabecera, para no gastar alto) lo abre
   entero en una ventana. */
export function InfoCard({ title, color = 'var(--accent)', action, onMore, forceMore = false, children }) {
  const ref = useRef(null);
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !onMore) return undefined;
    const check = () => setClipped(el.scrollHeight > el.clientHeight + 1
      || [...el.querySelectorAll('[data-clip]')].some(x => x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1));
    check();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onMore, children]);
  return (
    <section className="sg__card sg__card--fixed" aria-label={title}>
      <header className="sg__head">
        <span className="sg__bar" style={{ background: color }} aria-hidden="true" />
        <h3 className="sg__title">{title}</h3>
        {onMore && (clipped || forceMore) && <button type="button" className="sg__more" onClick={onMore} aria-label={`Ver más: ${title}`}>Ver más</button>}
        {action}
      </header>
      <div className="sg__body" ref={ref}>{children}</div>
    </section>
  );
}

/* Ventana con el contenido entero de una tarjeta. */
export function InfoWindow({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => (ref.current ? createFocusTrap(ref.current, document.activeElement) : undefined), []);
  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-label={title} {...overlayCloseProps(onClose)}>
      <div className="el__modal gm" ref={ref} onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <h2 className="wa__title">{title}</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="gm__list-body">{children}</div>
      </div>
    </div>
  );
}

/* Objetivo en 28 px: título y "100 → 108 de 120 kg"; debajo, la barra. */
export function GoalMini({ goal, ctx, onEdit, onReached }) {
  const d = describeGoal(goal, ctx);
  return (
    <li className="gmini">
      <button type="button" className="gmini__btn" onClick={() => (d.reached ? onReached() : onEdit(goal))}>
        <span className="gmini__title" data-clip>{goal.title}</span>
        <span className={d.reached ? 'gmini__ok' : 'gmini__txt'}>{d.reached ? 'Meta alcanzada' : d.line}</span>
      </button>
      {d.pct !== null && (
        <span className="gl__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={d.pct} aria-label={`Progreso de ${goal.title}`}>
          <span className={`gl__fill ${d.reached ? 'gl__fill--done' : ''}`} style={{ width: `${d.pct}%` }} />
        </span>
      )}
    </li>
  );
}
