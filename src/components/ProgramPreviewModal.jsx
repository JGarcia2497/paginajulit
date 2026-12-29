import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Pencil, Copy, Send, Ban, Check } from 'lucide-react';
import { storage } from '../services/storage';
import { overlayCloseProps } from '../utils/overlayClose';
import { createFocusTrap } from '../utils/focusTrap';
import { toDateKey } from '../utils/dateUtils';
import { formatShortDay } from './today/todayUtils';
import { WEEKDAYS } from '../utils/programSessions';
import { templateWeeks, assignedWeeks, daysPerWeek, openingWeek, programWeekOf } from '../utils/programView';
import { assignmentState, SESSION_STATES } from '../utils/sessionStatus';
import SessionBlocks from './ui/SessionBlocks';
import WorkoutPreviewModal from './WorkoutPreviewModal';
import AssignmentDetailModal from './AssignmentDetailModal';
import './assign/WorkoutAssignmentModal.css';
import './ProgramPreview.css';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function stateText(session, state, rpe, todayKey) {
  const date = String(session.scheduledAt).slice(0, 10);
  const day = formatShortDay(date);
  if (state === 'completed') return `Completada el ${day}${rpe != null ? ` · RPE ${rpe}` : ''}`;
  if (state === 'missed') return `No hecha · ${day}`;
  if (state === 'cancelled') return `Cancelada · ${day}`;
  if (date === todayKey) return 'Hoy';
  const t = new Date();
  return date === toDateKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1)) ? `Mañana, ${day}` : cap(day);
}

/* Ventana "Ver" de un programa (fase 16): una fila de semanas y, debajo, una
   columna por día de entreno con sus ejercicios.
   - Con `assignment` (ficha del cliente): lo asignado a esa persona, es decir,
     la copia de cada sesión con sus cargas y su estado.
   - Sin él (Entrenamientos › Programas): la plantilla.
   Solo salen los botones cuyo manejador se pasa. */
export default function ProgramPreviewModal({ program, assignment = null, client = null, activeAssignments = 0, teams = [], onClose, onEdit, onDuplicate, onAssign, onCancel }) {
  const [data, setData] = useState(null);
  const [chosen, setChosen] = useState(null);
  const [open, setOpen] = useState(null); // { workout } | { event }
  const ref = useRef(null);
  const todayKey = toDateKey(new Date());

  useEffect(() => {
    let off = false;
    const load = assignment
      ? Promise.all([storage.getProgramAssignmentSessions(assignment), storage.getWorkoutResults(assignment.clientId)])
        .then(([sessions, results]) => ({ sessions, rpe: new Map(results.map(r => [String(r.assignmentId || r.workoutAssignmentId), r.feedbackRpe])) }))
      : Promise.all([storage.getWorkouts(), storage.getExercises()])
        .then(([workouts, exercises]) => ({
          workouts: new Map(workouts.map(w => [String(w.id), w])),
          names: new Map(exercises.map(e => [String(e.id), e.name])),
        }));
    load.then(d => { if (!off) setData(d); }).catch(err => { console.error(err); if (!off) setData({ error: true }); });
    return () => { off = true; };
  }, [assignment]);

  // Con una sesión abierta encima, Escape cierra esa y no el programa.
  useEffect(() => {
    if (open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, open]);
  useEffect(() => (ref.current ? createFocusTrap(ref.current, document.activeElement) : undefined), []);

  const name = program?.name || assignment?.plannedSnapshot?.name || 'Programa';
  const weeks = useMemo(() => (assignment
    ? assignedWeeks(program || assignment.plannedSnapshot, assignment.startDate, data?.sessions)
    : templateWeeks(program)), [assignment, program, data]);
  const { open: first, current } = openingWeek(assignment?.startDate, todayKey, weeks.length);
  const nowWeek = assignment ? programWeekOf(assignment.startDate, todayKey) : null;
  const week = weeks.find(w => w.number === (chosen ?? first)) || weeks[0];
  const perWeek = daysPerWeek(weeks);

  const column = (d) => {
    if (d.session) {
      const s = d.session;
      const state = assignmentState(s, todayKey);
      return {
        title: s.plannedSnapshot?.name || 'Sesión',
        sub: stateText(s, state, data.rpe.get(String(s.id)), todayKey),
        color: SESSION_STATES[state]?.text,
        struck: state === 'cancelled',
        blocks: s.plannedSnapshot?.blocks || [],
        onOpen: () => setOpen({ event: {
          id: `wa-${s.id}`, type: 'workout', date: d.date, title: s.plannedSnapshot?.name || 'Sesión', status: s.status,
          clientId: s.clientId, clientName: client ? `${client.firstName || ''} ${client.lastName || ''}`.trim() : '', assignmentId: s.id, cancelReason: s.cancelReason,
        } }),
      };
    }
    const w = data.workouts.get(d.workoutId);
    return { title: w?.name || 'Sesión borrada de la librería', blocks: w?.blocks || null, onOpen: w ? () => setOpen({ workout: w }) : null };
  };

  return (
    <>
      <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="ppv-title" {...overlayCloseProps(() => onClose())}>
        <div className="el__modal ppv" ref={ref} onClick={e => e.stopPropagation()}>
          <div className="wa__header ppv__header">
            <h2 id="ppv-title" className="wa__title">{name}</h2>
            <span className="ppv__sub">
              {plural(weeks.length, 'semana', 'semanas')}{perWeek > 0 && ` · ${plural(perWeek, 'día', 'días')} por semana`}
              {!assignment && activeAssignments > 0 && ` · ${plural(activeAssignments, 'cliente activo', 'clientes activos')}`}
              {!assignment && teams.length > 0 && ` · ${teams.length === 1 ? 'Equipo' : 'Equipos'}: ${teams.join(', ')}`}
            </span>
            <div className="ppv__btns">
              {onCancel && (assignment || activeAssignments + teams.length > 0) && (
                <button type="button" className="ppv__btn" onClick={onCancel}><Ban size={14} aria-hidden="true" /> {assignment ? 'Desasignar' : 'Cancelar programa'}</button>
              )}
              {onDuplicate && <button type="button" className="ppv__btn" onClick={onDuplicate}><Copy size={14} aria-hidden="true" /> Duplicar</button>}
              {onEdit && <button type="button" className="ppv__btn" onClick={onEdit}><Pencil size={14} aria-hidden="true" /> Editar</button>}
              {onAssign && <button type="button" className="ppv__btn ppv__btn--primary" onClick={onAssign}><Send size={14} aria-hidden="true" /> Asignar</button>}
            </div>
            <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar"><X size={18} aria-hidden="true" /></button>
          </div>

          <div className="ppv__body">
            {program?.description && <p className="ppv__desc" title={program.description}>{program.description}</p>}
            {!data && <p className="ppv__muted" role="status">Cargando sesiones…</p>}
            {data?.error && <p className="ppv__muted" role="alert">No se pudieron cargar las sesiones de este programa.</p>}
            {data && !data.error && weeks.length === 0 && <p className="ppv__muted">Este programa todavía no tiene semanas.</p>}
            {data && !data.error && week && (
              <>
                <div className="ppv__weeks" role="group" aria-label="Semanas">
                  {weeks.map(w => {
                    const past = nowWeek !== null && w.number < nowWeek;
                    const on = w.number === week.number;
                    return (
                      <button key={w.number} type="button" className={`ppv__wk ${on ? 'ppv__wk--on' : ''} ${w.number === current ? 'ppv__wk--now' : ''}`}
                        aria-pressed={on} onClick={() => setChosen(w.number)}>
                        Sem. {w.number}{w.label && ` · ${w.label}`}{w.number === current && ' · actual'}
                        {past && <Check size={13} strokeWidth={2.5} aria-label="pasada" />}
                      </button>
                    );
                  })}
                </div>
                {week.note && <p className="ppv__desc" title={week.note}>{week.note}</p>}
                {week.days.length === 0 ? (
                  <p className="ppv__muted">{assignment && data.sessions.length === 0 ? 'Este programa no tiene sesiones.' : 'Semana de descanso.'}</p>
                ) : (
                  <div className="ppv__days" style={{ '--n': Math.min(4, week.days.length) }} key={week.number}>
                    {week.days.map(d => {
                      const c = column(d);
                      return (
                        <article key={d.key} className="ppv__day">
                          <button type="button" className="ppv__day-head" onClick={c.onOpen || undefined} disabled={!c.onOpen}>
                            <span className={`ppv__day-title ${c.struck ? 'ppv__day-title--off' : ''}`}>{cap(WEEKDAYS[d.dow]?.label || '')} · {c.title}</span>
                            {c.sub && <span className="ppv__day-sub" style={{ color: c.color }}>{c.sub}</span>}
                          </button>
                          <div className="ppv__day-body" tabIndex={-1}>
                            {c.blocks && <SessionBlocks blocks={c.blocks} nameOf={id => data.names?.get(String(id))} />}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      {open?.workout && <WorkoutPreviewModal workout={open.workout} onClose={() => setOpen(null)} />}
      {open?.event && <AssignmentDetailModal event={open.event} readOnly onClose={() => setOpen(null)} />}
    </>
  );
}
