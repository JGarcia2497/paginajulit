import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Plus, Trash2, ChevronUp, ChevronDown } from 'lucide-react';
import { storage } from '../services/storage';
import { overlayCloseProps } from '../utils/overlayClose';
import { WEEKDAYS, MAX_PACKAGE_WEEKS, buildProgramFromSessions } from '../utils/programSessions';
import './assign/WorkoutAssignmentModal.css';
import './ProgramFromSessions.css';

/* "Crear desde sesiones" (fase 9): se eligen varias sesiones en orden, cuántas
   semanas dura y qué días de la semana va cada una; genera el programa semana
   a semana y lo abre en el constructor para retocarlo. */
let rowSeq = 0;
const newRow = () => ({ key: ++rowSeq, workoutId: '', days: [] });

export default function ProgramFromSessionsModal({ onClose, onGenerate }) {
  const [workouts, setWorkouts] = useState([]);
  const [name, setName] = useState('');
  const [weeks, setWeeks] = useState(4);
  const [rows, setRows] = useState(() => [newRow(), newRow()]);
  const [errorMsg, setErrorMsg] = useState('');
  const nameRef = useRef(null);

  useEffect(() => {
    storage.getWorkouts().then(setWorkouts).catch(() => setErrorMsg('No se pudieron cargar las sesiones.'));
    nameRef.current?.focus();
  }, []);

  const byId = useMemo(() => new Map(workouts.map(w => [String(w.id), w])), [workouts]);
  const patch = (key, changes) => setRows(prev => prev.map(r => (r.key === key ? { ...r, ...changes } : r)));
  const toggleDay = (row, offset) => patch(row.key, {
    days: row.days.includes(offset) ? row.days.filter(d => d !== offset) : [...row.days, offset].sort((a, b) => a - b),
  });
  const move = (idx, dir) => setRows(prev => {
    const next = [...prev];
    const to = idx + dir;
    if (to < 0 || to >= next.length) return prev;
    [next[idx], next[to]] = [next[to], next[idx]];
    return next;
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!name.trim()) { setErrorMsg('Ponle un nombre al programa.'); return; }
    const res = buildProgramFromSessions({ name, weeks, items: rows });
    if (res.error) { setErrorMsg(res.error); return; }
    onGenerate(res.program);
  };

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="pfs-title" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal pfs" onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <h2 id="pfs-title" className="wa__title">Crear programa desde sesiones</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar">
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="wa__form" noValidate>
          <div className="pfs__body">
            <div className="pfs__top">
              <label className="pfs__field">
                <span className="wa__label">Nombre del programa *</span>
                <input ref={nameRef} className="pfs__input" value={name} onChange={e => setName(e.target.value)} placeholder="ej. Fuerza 4 semanas" />
              </label>
              <label className="pfs__field pfs__field--weeks">
                <span className="wa__label">Semanas</span>
                <input
                  type="number" className="wa__weeks" min={1} max={MAX_PACKAGE_WEEKS} value={weeks}
                  onChange={e => setWeeks(e.target.value === '' ? '' : Math.min(MAX_PACKAGE_WEEKS, Math.max(1, Number(e.target.value))))}
                />
              </label>
            </div>

            <h3 className="wa__label">Sesiones, en orden</h3>
            <p className="pfs__hint">Cada sesión se repite todas las semanas en los días que marques. Después podrás cambiar lo que quieras en el programa.</p>

            <div className="pfs__rows">
              {rows.map((row, idx) => (
                <div key={row.key} className="pfs__row">
                  <span className="pfs__n" aria-hidden="true">{idx + 1}</span>
                  <select
                    className="pfs__select"
                    value={row.workoutId}
                    onChange={e => patch(row.key, { workoutId: e.target.value })}
                    aria-label={`Sesión ${idx + 1}`}
                  >
                    <option value="">Elige una sesión…</option>
                    {workouts.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                  <div className="pfs__days" role="group" aria-label={`Días de la sesión ${idx + 1}`}>
                    {WEEKDAYS.map(d => (
                      <button
                        key={d.offset} type="button"
                        className={`pfs__day ${row.days.includes(d.offset) ? 'pfs__day--on' : ''}`}
                        aria-pressed={row.days.includes(d.offset)}
                        aria-label={d.label}
                        title={d.label}
                        onClick={() => toggleDay(row, d.offset)}
                      >{d.short}</button>
                    ))}
                  </div>
                  <div className="pfs__tools">
                    <button type="button" className="pfs__icon" onClick={() => move(idx, -1)} disabled={idx === 0} aria-label="Subir sesión"><ChevronUp size={16} strokeWidth={2} aria-hidden="true" /></button>
                    <button type="button" className="pfs__icon" onClick={() => move(idx, 1)} disabled={idx === rows.length - 1} aria-label="Bajar sesión"><ChevronDown size={16} strokeWidth={2} aria-hidden="true" /></button>
                    <button type="button" className="pfs__icon" onClick={() => setRows(prev => (prev.length > 1 ? prev.filter(r => r.key !== row.key) : prev))} disabled={rows.length === 1} aria-label="Quitar sesión"><Trash2 size={15} strokeWidth={2} aria-hidden="true" /></button>
                  </div>
                  {row.workoutId && byId.get(String(row.workoutId))?.blocks?.some(b => b.type === 'cycle') && (
                    <span className="pfs__cycle">Lleva un ciclo: cada repetición usará la siguiente aparición.</span>
                  )}
                </div>
              ))}
            </div>
            <button type="button" className="pfs__add" onClick={() => setRows(prev => [...prev, newRow()])}>
              <Plus size={16} strokeWidth={2.5} aria-hidden="true" /> Añadir sesión
            </button>
          </div>

          <div className="wa__foot">
            {errorMsg && <p className="wa__error" role="alert">{errorMsg}</p>}
            <button type="button" className="el__btn el__btn--ghost" onClick={onClose}>Cancelar</button>
            <button type="submit" className="el__btn el__btn--primary">Generar programa</button>
          </div>
        </form>
      </div>
    </div>
  );
}
