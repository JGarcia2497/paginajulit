import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { createFocusTrap } from '../../utils/focusTrap';
import { overlayCloseProps } from '../../utils/overlayClose';
import FilterSelect from '../ui/FilterSelect';
import GoalRow from './GoalRow';
import '../assign/WorkoutAssignmentModal.css';
import './goals.css';

const FILTERS = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'Activos' },
  { value: 'achieved', label: 'Conseguidos' },
  { value: 'discarded', label: 'Descartados' },
];
const ORDER = { active: 0, achieved: 1, discarded: 2 };

/* Lista completa de objetivos (activos, conseguidos y descartados) con filtro de estado. */
export default function GoalsListModal({ goals, text = '', ctx, onClose, onEdit, onAchieve, onAdd }) {
  const [filter, setFilter] = useState('all');
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => (ref.current ? createFocusTrap(ref.current, document.activeElement) : undefined), []);

  const list = useMemo(() => goals
    .filter(g => filter === 'all' || g.status === filter)
    .sort((a, b) => (ORDER[a.status] - ORDER[b.status])
      || (a.deadline || '9999').localeCompare(b.deadline || '9999')
      || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))), [goals, filter]);

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="gl-title" {...overlayCloseProps(onClose)}>
      <div className="el__modal gm" ref={ref} onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <h2 id="gl-title" className="wa__title">Objetivos</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="gm__list-body">
          <div className="gm__bar">
            {goals.length > 0 && <FilterSelect size="sm" ariaLabel="Filtrar por estado" clearable={false} options={FILTERS} value={filter} onChange={v => setFilter(v || 'all')} />}
            {onAdd && <button type="button" className="gl__add" onClick={onAdd}>Añadir objetivo</button>}
          </div>
          {list.length === 0 ? (goals.length > 0 && <p className="gm__empty">No hay objetivos con este estado.</p>) : (
            <ul className="gl__list">
              {list.map(g => <GoalRow key={g.id} goal={g} ctx={ctx} showState onEdit={onEdit} onAchieve={onAchieve} />)}
            </ul>
          )}
          {text && <div><h3 className="gm__sub">De la valoración</h3><p className="gm__text">{text}</p></div>}
        </div>
      </div>
    </div>
  );
}
