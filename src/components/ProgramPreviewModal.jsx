import { useEffect, useMemo, useState } from 'react';
import { X, Pencil, Copy, Send, Ban } from 'lucide-react';
import { storage } from '../services/storage';
import { overlayCloseProps } from '../utils/overlayClose';
import { SESSION_KINDS, sessionKind } from '../utils/blockTypes';
import { WEEKDAYS } from '../utils/programSessions';
import './assign/WorkoutAssignmentModal.css';
import './ProgramPreview.css';

/* Vista previa de un programa (ventana emergente, como la de las sesiones):
   semanas y, en cada una, la sesión de cada día con la barrita de su color
   (el del tipo de sesión). Desde aquí se asigna, edita, duplica o cancela. */
export default function ProgramPreviewModal({ program, activeAssignments = 0, onClose, onEdit, onDuplicate, onAssign, onCancel }) {
  const [workouts, setWorkouts] = useState(null);

  useEffect(() => {
    storage.getWorkouts().then(setWorkouts).catch(() => setWorkouts([]));
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const byId = useMemo(() => new Map((workouts || []).map(w => [String(w.id), w])), [workouts]);
  const weeks = program.weeks || [];
  const sessionCount = weeks.reduce((n, w) => n + (w.days || []).filter(d => !d.restDay && d.workoutId).length, 0);

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="ppv-title" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal ppv" onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <div className="ppv__head">
            <h2 id="ppv-title" className="wa__title">{program.name}</h2>
            <span className="ppv__sub">
              {program.durationWeeks || weeks.length} semana{(program.durationWeeks || weeks.length) === 1 ? '' : 's'} · {sessionCount} sesion{sessionCount === 1 ? '' : 'es'}
              {activeAssignments > 0 && ` · ${activeAssignments} cliente${activeAssignments === 1 ? '' : 's'} activo${activeAssignments === 1 ? '' : 's'}`}
            </span>
          </div>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar vista previa">
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="ppv__body">
          {program.description && <p className="ppv__desc">{program.description}</p>}
          {workouts === null ? (
            <p className="ppv__muted" role="status">Cargando sesiones…</p>
          ) : weeks.length === 0 ? (
            <p className="ppv__muted">Este programa todavía no tiene semanas.</p>
          ) : weeks.map(w => {
            const days = (w.days || []).filter(d => !d.restDay && d.workoutId).sort((a, b) => a.dayOffset - b.dayOffset);
            return (
              <section key={w.weekNumber} className="ppv__week" aria-label={w.name || `Semana ${w.weekNumber}`}>
                <h3 className="ppv__week-name">
                  {w.name || `Semana ${w.weekNumber}`}
                  {(w.phase || w.objectives) && <span className="ppv__week-note"> · {w.phase || w.objectives}</span>}
                </h3>
                {days.length === 0 ? (
                  <p className="ppv__muted">Semana de descanso.</p>
                ) : (
                  <ul className="ppv__days">
                    {days.map(d => {
                      const wk = byId.get(String(d.workoutId));
                      const kind = SESSION_KINDS[sessionKind(wk?.blocks, wk?.kindOverride)];
                      return (
                        <li key={d.dayOffset} className="ppv__day">
                          <span className="ppv__dow">{WEEKDAYS[d.dayOffset]?.label.slice(0, 3)}</span>
                          <span className="ppv__bar" style={{ background: kind.color }} title={`Sesión de ${kind.label.toLowerCase()}`} aria-hidden="true" />
                          <span className="ppv__name">{wk?.name || 'Sesión eliminada'}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>

        <div className="wa__foot ppv__foot">
          {activeAssignments > 0 && onCancel && (
            <button type="button" className="el__btn el__btn--ghost ppv__cancel" onClick={onCancel}>
              <Ban size={15} strokeWidth={2} aria-hidden="true" /> Cancelar programa
            </button>
          )}
          {onDuplicate && (
            <button type="button" className="el__btn el__btn--ghost" onClick={onDuplicate}>
              <Copy size={15} strokeWidth={2} aria-hidden="true" /> Duplicar
            </button>
          )}
          {onEdit && (
            <button type="button" className="el__btn el__btn--ghost" onClick={onEdit}>
              <Pencil size={15} strokeWidth={2} aria-hidden="true" /> Editar
            </button>
          )}
          {onAssign && (
            <button type="button" className="el__btn el__btn--primary" onClick={onAssign}>
              <Send size={15} strokeWidth={2} aria-hidden="true" /> Asignar
            </button>
          )}
          {!onAssign && !onEdit && !onDuplicate && (
            <button type="button" className="el__btn el__btn--ghost" onClick={onClose}>Cerrar</button>
          )}
        </div>
      </div>
    </div>
  );
}
