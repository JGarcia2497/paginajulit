import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { TIMELINE_TYPES, timelineColor, isOpenable } from '../../utils/timeline';
import { createFocusTrap } from '../../utils/focusTrap';
import { overlayCloseProps } from '../../utils/overlayClose';
import { parseKey } from '../today/todayUtils';
import FilterSelect from '../ui/FilterSelect';
import '../assign/WorkoutAssignmentModal.css';
import '../goals/goals.css';
import './timeline.css';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dayLabel = (key) => { const d = parseKey(key); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };

/* Una línea por hito: fecha en gris, texto corto y barrita lateral del color del tipo. */
export function TimelineList({ items, onOpen }) {
  return (
    <ul className="tl__list">
      {items.map(it => (
        <li key={it.id} className="tl__row" style={{ '--tl-c': timelineColor(it.type) }}>
          <span className="tl__side" aria-hidden="true" />
          <span className="tl__date">{dayLabel(it.date)}</span>
          {isOpenable(it) ? (
            <button type="button" className="tl__text tl__text--btn" onClick={() => onOpen(it)}>{it.text}</button>
          ) : (
            <span className="tl__text">{it.text}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/* "Ver todo": la lista completa con filtro por tipo y scroll. */
export function TimelineModal({ items, onClose, onOpen }) {
  const [type, setType] = useState('all');
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => (ref.current ? createFocusTrap(ref.current, document.activeElement) : undefined), []);

  const present = useMemo(() => new Set(items.map(i => i.type)), [items]);
  const options = [{ value: 'all', label: 'Todos los tipos' }, ...TIMELINE_TYPES.filter(t => present.has(t.value)).map(t => ({ value: t.value, label: t.label }))];
  const list = type === 'all' ? items : items.filter(i => i.type === type);

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="tl-title" {...overlayCloseProps(onClose)}>
      <div className="el__modal gm" ref={ref} onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <h2 id="tl-title" className="wa__title">Línea de tiempo</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="gm__list-body">
          <div className="gm__bar">
            <FilterSelect size="sm" ariaLabel="Filtrar por tipo" clearable={false} options={options} value={type} onChange={v => setType(v || 'all')} />
          </div>
          {list.length === 0 ? <p className="gm__empty">No hay hitos de este tipo.</p> : <TimelineList items={list} onOpen={onOpen} />}
        </div>
      </div>
    </div>
  );
}
