import { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import { overlayCloseProps } from '../../utils/overlayClose';
import { normalizeCycle, occurrences, occurrenceText, sessionLetter, cellText, cellKey } from '../../utils/cycles';
import { ExerciseThumb } from './ExercisePanel';
import '../assign/WorkoutAssignmentModal.css';
import './CycleBlockPanel.css';

/* Panel con el contenido de un bloque de ciclo (se abre al pulsar el bloque o
   su ojo): nombre, semanas y sesiones, los ejercicios con su carga en la
   aparición elegida y una tira de semanas con la actual marcada. Desde aquí
   se cambia la aparición de ejemplo (`occurrence` = índice, 0 = S1-A). */
export default function CycleBlockPanel({ cycle: rawCycle, occurrence, exerciseNameById, exerciseById, onChange, onClose }) {
  const cycle = useMemo(() => normalizeCycle(rawCycle), [rawCycle]);
  const occs = useMemo(() => occurrences(cycle), [cycle]);
  const current = occs[Math.min(Math.max(0, occurrence), occs.length - 1)] || occs[0];

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const weeks = Array.from({ length: cycle.weeks }, (_, i) => i + 1);
  const go = (week, session) => onChange((week - 1) * cycle.perWeek + session);

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="cbp-title" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal cbp" onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <div className="cbp__head">
            <h2 id="cbp-title" className="wa__title">{cycle.name || 'Ciclo'}</h2>
            <span className="cbp__sub">{cycle.weeks} semana{cycle.weeks === 1 ? '' : 's'} · {cycle.perWeek} sesion{cycle.perWeek === 1 ? '' : 'es'} por semana · {cycle.rows.length} ejercicio{cycle.rows.length === 1 ? '' : 's'}</span>
          </div>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar">
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="cbp__body">
          <div className="cbp__strip" role="group" aria-label="Semana de la aparición de ejemplo">
            {weeks.map(w => (
              <button
                key={w}
                type="button"
                className={`cbp__week ${current.week === w ? 'cbp__week--on' : ''}`}
                aria-pressed={current.week === w}
                onClick={() => go(w, Math.min(current.session, cycle.perWeek - 1))}
              >S{w}</button>
            ))}
          </div>
          {cycle.perWeek > 1 && (
            <div className="cbp__strip" role="group" aria-label="Sesión de la aparición de ejemplo">
              {Array.from({ length: cycle.perWeek }, (_, s) => (
                <button
                  key={s}
                  type="button"
                  className={`cbp__week ${current.session === s ? 'cbp__week--on' : ''}`}
                  aria-pressed={current.session === s}
                  onClick={() => go(current.week, s)}
                  title={`Sesión ${sessionLetter(s)}`}
                >{sessionLetter(s)}</button>
              ))}
            </div>
          )}

          <h3 className="cbp__now">Semana {current.week} de {cycle.weeks} · sesión {sessionLetter(current.session)}</h3>
          <p className="cbp__muted">Aparición de ejemplo: {current.label}. Al asignar, cada cliente recibe la que le toque.</p>

          {cycle.rows.length === 0 ? (
            <p className="cbp__muted">El ciclo aún no tiene ejercicios.</p>
          ) : (
            <ul className="cbp__list">
              {cycle.rows.map(row => {
                const text = cellText(row, row.cells[cellKey(current.week, current.session)]);
                return (
                  <li key={row.id} className="cbp__row">
                    <span className="cbp__ex">
                      <ExerciseThumb image={exerciseById?.get(String(row.exerciseId))?.image} videoUrl={exerciseById?.get(String(row.exerciseId))?.videoUrl} className="cbp__thumb" />
                      <span className="cbp__name">{exerciseNameById.get(String(row.exerciseId)) || 'Ejercicio'}</span>
                    </span>
                    <span className="cbp__dose">{text || '—'}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <span className="sr-only">{occurrenceText(current.week, current.session)}</span>
        </div>

        <div className="wa__foot">
          <button type="button" className="el__btn el__btn--primary" onClick={onClose}>Listo</button>
        </div>
      </div>
    </div>
  );
}
