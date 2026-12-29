import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { storage } from '../../services/storage';
import { toDateKey, formatDayKey } from '../../utils/dateUtils';
import { sessionState, SESSION_STATES } from '../../utils/sessionStatus';
import { mondayOf } from '../../utils/programSessions';
import { discomfortSummary, hasDiscomfort } from '../../utils/workoutResult';
import { overlayCloseProps } from '../../utils/overlayClose';
import { toast } from '../../utils/toast';
import { endKey } from '../ClientPrograms';
import SegmentedControl from '../ui/SegmentedControl';
import AssignmentDetailModal from '../AssignmentDetailModal';
import { RescheduleModal } from '../RescheduleModal';
import WorkoutAssignmentModal from '../WorkoutAssignmentModal';
import ProgramPreviewModal from '../ProgramPreviewModal';
import ProgramAssignmentModal from '../ProgramAssignmentModal';
import ProgramCancelModal from '../ProgramCancelModal';
import '../assign/WorkoutAssignmentModal.css';
import './history.css';

const DAYS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const FILTERS = [
  { value: 'todas', label: 'Todas' },
  { value: 'hechas', label: 'Realizadas' },
  { value: 'proximas', label: 'Próximas' },
];

const keyOf = (a) => (a?.scheduledAt || '').split('T')[0];

/* Historial y programas de la ficha (9e · parte 5): calendario mensual a la
   izquierda y, a la derecha, el programa actual, las próximas sesiones y los
   programas anteriores. */
export default function ClientHistory({ client, listView = null, onChanged }) {
  const todayKey = toDateKey(new Date());
  const [view, setView] = useState('calendario');
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [filter, setFilter] = useState('todas');
  const [selected, setSelected] = useState(todayKey);
  const [events, setEvents] = useState([]);
  const [assignments, setAssignments] = useState(null);
  const [pas, setPas] = useState(null);
  const [programs, setPrograms] = useState([]);
  const [reload, setReload] = useState(0);

  const [detail, setDetail] = useState(null);
  const [resched, setResched] = useState(null);
  const [assignDate, setAssignDate] = useState(null);
  const [preview, setPreview] = useState(null);   // programa
  const [assignProgram, setAssignProgram] = useState(false);   // elegir programa
  const [assignProgId, setAssignProgId] = useState(null);     // programa elegido
  const [cancelling, setCancelling] = useState(null);
  const [popup, setPopup] = useState(null);       // 'proximas' | 'anteriores'
  const refresh = () => { setReload(n => n + 1); onChanged?.(); };
  const anyPopup = popup || assignProgram;
  useEffect(() => {
    if (!anyPopup) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { setPopup(null); setAssignProgram(false); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [anyPopup]);

  // Datos que no dependen del mes
  useEffect(() => {
    let off = false;
    Promise.all([
      storage.getWorkoutAssignments(client.id),
      storage.getProgramAssignments(client.id),
      storage.getPrograms(),
    ]).then(([a, p, pr]) => { if (!off) { setAssignments(a); setPas(p); setPrograms(pr); } })
      .catch(err => { console.error(err); if (!off) { setAssignments([]); setPas([]); } });
    return () => { off = true; };
  }, [client.id, reload]);

  // Eventos del mes
  useEffect(() => {
    let off = false;
    const y = month.getFullYear(), m = month.getMonth();
    storage.getCalendarEvents({
      startDate: toDateKey(new Date(y, m, 1)), endDate: toDateKey(new Date(y, m + 1, 0)),
      clientId: client.id, includeCoachInfo: false,
    }).then(evs => { if (!off) setEvents(evs); })
      .catch(err => { console.error(err); if (!off) setEvents([]); });
    return () => { off = true; };
  }, [client.id, month, reload]);

  const progName = useCallback((pa) => programs.find(p => String(p.id) === String(pa.programId))?.name || 'Programa eliminado', [programs]);
  const progRange = useCallback((pa) => {
    const prog = programs.find(p => String(p.id) === String(pa.programId));
    return { start: mondayOf(pa.startDate) || pa.startDate, end: pa.endDate || endKey(pa.startDate, prog?.durationWeeks) };
  }, [programs]);

  const active = (pas || []).find(p => p.status === 'active') || null;
  const previous = useMemo(() => (pas || []).filter(p => p !== active && p.status !== 'active')
    .sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || ''))), [pas, active]);

  const upcoming = useMemo(() => (assignments || [])
    .filter(a => keyOf(a) >= todayKey && ['pending', 'in_progress', 'scheduled'].includes(a.status))
    .sort((a, b) => keyOf(a).localeCompare(keyOf(b))), [assignments, todayKey]);

  const programDays = useMemo(() => {
    if (!active) return null;
    const r = progRange(active);
    return r.start && r.end ? r : null;
  }, [active, progRange]);

  const stateOf = (ev) => sessionState({ status: ev.status, date: ev.date, type: ev.type }, todayKey);
  const shown = events.filter(ev => {
    const st = stateOf(ev);
    if (!st) return false;
    if (filter === 'hechas') return st === 'completed';
    if (filter === 'proximas') return st === 'scheduled';
    return true;
  });
  const byDay = useMemo(() => {
    const map = {};
    shown.forEach(ev => { (map[ev.date] ||= []).push(ev); });
    return map;
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps

  const cells = useMemo(() => {
    const y = month.getFullYear(), m = month.getMonth();
    const lead = (new Date(y, m, 1).getDay() + 6) % 7;
    const n = new Date(y, m + 1, 0).getDate();
    const list = Array(lead).fill(null);
    for (let d = 1; d <= n; d++) list.push(toDateKey(new Date(y, m, d)));
    while (list.length % 7) list.push(null);
    return list;
  }, [month]);

  const dayEvents = byDay[selected] || [];
  const monthLabel = month.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

  const openEvent = (ev) => setDetail(ev);
  const openAssignment = (a) => setDetail({
    id: `wa-${a.id}`, type: 'workout', date: keyOf(a), title: a.plannedSnapshot?.name || 'Sesión',
    clientId: client.id, clientName: `${client.firstName || ''} ${client.lastName || ''}`.trim(),
    status: a.status, assignmentId: a.id, scheduledAt: keyOf(a), programAssignmentId: a.programAssignmentId || null,
  });

  const stateDot = (st) => <span className="hs__dot" style={{ background: SESSION_STATES[st]?.color }} aria-hidden="true" />;

  if (assignments === null || pas === null) return <p className="hs__muted" role="status">Cargando historial…</p>;

  const activeSessions = active ? assignments.filter(a => String(a.programAssignmentId) === String(active.id)) : [];
  const doneCount = activeSessions.filter(a => a.status === 'completed').length;
  const activePct = Number(active?.progressPercentage) || 0;
  const activeProgram = active ? programs.find(p => String(p.id) === String(active.programId)) : null;
  const weekNow = active && programDays
    ? Math.min(Math.max(Math.floor((new Date(todayKey) - new Date(programDays.start)) / 604800000) + 1, 1), activeProgram?.durationWeeks || 99)
    : null;

  return (
    <div className="hs">
      <div className="hs__bar">
        <SegmentedControl ariaLabel="Vista del historial" value={view} onChange={setView}
          options={[{ value: 'calendario', label: 'Calendario' }, { value: 'lista', label: 'Lista' }]} />
      </div>

      {view === 'lista' ? listView : (
        <div className="hs__grid">
          <section className="hs__card hs__cal" aria-label="Calendario">
            <div className="hs__cal-head">
              <div className="hs__nav">
                <button type="button" className="hs__icon" aria-label="Mes anterior" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
                <span className="hs__month">{monthLabel}</span>
                <button type="button" className="hs__icon" aria-label="Mes siguiente" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
                <button type="button" className="hs__today" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); setSelected(todayKey); }}>Hoy</button>
              </div>
              <SegmentedControl size="sm" ariaLabel="Qué sesiones ver" value={filter} onChange={setFilter} options={FILTERS} />
            </div>
            <div className="hs__week" aria-hidden="true">{DAYS.map(d => <span key={d}>{d}</span>)}</div>
            <div className="hs__days">
              {cells.map((key, i) => {
                if (!key) return <span key={i} className="hs__cell hs__cell--blank" />;
                const evs = byDay[key] || [];
                const inProg = programDays && key >= programDays.start && key <= programDays.end;
                const states = [...new Set(evs.map(stateOf))];
                return (
                  <button key={key} type="button"
                    className={`hs__cell${inProg ? ' hs__cell--prog' : ''}${key === todayKey ? ' hs__cell--today' : ''}${key === selected ? ' hs__cell--sel' : ''}`}
                    aria-label={`${formatDayKey(key)}${evs.length ? `, ${evs.length} sesión${evs.length === 1 ? '' : 'es'}` : ''}`}
                    aria-pressed={key === selected}
                    onClick={() => setSelected(key)}>
                    <span className="hs__num">{Number(key.slice(8))}</span>
                    <span className="hs__dots">{states.map(st => <span key={st}>{stateDot(st)}</span>)}</span>
                  </button>
                );
              })}
            </div>
            <div className="hs__legend">
              {['completed', 'scheduled', 'missed', 'cancelled'].map(st => <span key={st}>{stateDot(st)}{SESSION_STATES[st].label}</span>)}
            </div>

            <div className="hs__day">
              <h3 className="hs__title">{formatDayKey(selected)}</h3>
              {dayEvents.length === 0 ? (
                <p className="hs__muted">Sin sesiones este día.</p>
              ) : (
                <ul className="hs__list">
                  {dayEvents.map(ev => {
                    const st = stateOf(ev);
                    return (
                      <li key={ev.id}>
                        <button type="button" className="hs__row" onClick={() => openEvent(ev)}>
                          {stateDot(st)}
                          <span className="hs__name">{ev.title}</span>
                          <DoneInfo ev={ev} />
                          <span className="hs__state" style={{ color: SESSION_STATES[st]?.text }}>{SESSION_STATES[st]?.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <button type="button" className="hs__link" onClick={() => setAssignDate(selected)}>Asignar sesión este día</button>
            </div>
          </section>

          <div className="hs__side">
            <section className="hs__card" aria-label="Programa actual">
              <h3 className="hs__title">Programa actual</h3>
              {active ? (
                <>
                  <p className="hs__strong">{progName(active)}</p>
                  <p className="hs__muted">{weekNow ? `Semana ${weekNow}${activeProgram?.durationWeeks ? ` de ${activeProgram.durationWeeks}` : ''} · ` : ''}{doneCount}/{activeSessions.filter(a => a.status !== 'cancelled').length} sesiones</p>
                  <span className="pm__progress-bar-wrap" title={`${activePct} %`}><span className="pm__progress-bar-fill" style={{ width: `${activePct}%` }} /></span>
                  <div className="hs__actions">
                    <button type="button" className="el__btn el__btn--ghost" disabled={!activeProgram} onClick={() => setPreview({ program: activeProgram, pa: active })}>Ver</button>
                    <button type="button" className="el__btn el__btn--ghost" onClick={() => setCancelling({ programName: progName(active), assignments: [active] })}>Desasignar</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="hs__muted">Sin programa asignado</p>
                  <div className="hs__actions"><button type="button" className="el__btn el__btn--primary" onClick={() => setAssignProgram(true)}>Asignar programa</button></div>
                </>
              )}
            </section>

            <section className="hs__card" aria-label="Próximas sesiones">
              <h3 className="hs__title">Próximas sesiones</h3>
              {upcoming.length === 0 ? <p className="hs__muted">No hay sesiones próximas.</p> : (
                <ul className="hs__list">
                  {upcoming.slice(0, 5).map(a => <UpRow key={a.id} a={a} todayKey={todayKey} onClick={() => openAssignment(a)} />)}
                </ul>
              )}
              {upcoming.length > 5 && <button type="button" className="hs__link" onClick={() => setPopup('proximas')}>Ver todas ({upcoming.length})</button>}
            </section>

            <section className="hs__card" aria-label="Programas anteriores">
              <h3 className="hs__title">Programas anteriores</h3>
              {previous.length === 0 ? <p className="hs__muted">Todavía no hay programas anteriores.</p> : (
                <ul className="hs__list">
                  {previous.slice(0, 3).map(pa => <PrevRow key={pa.id} pa={pa} name={progName(pa)} range={progRange(pa)}
                    onClick={() => { const p = programs.find(x => String(x.id) === String(pa.programId)); if (p) setPreview({ program: p, pa }); else toast.error('Ese programa ya no existe.'); }} />)}
                </ul>
              )}
              {previous.length > 3 && <button type="button" className="hs__link" onClick={() => setPopup('anteriores')}>Ver todos ({previous.length})</button>}
            </section>
          </div>
        </div>
      )}

      {popup && (
        <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-label={popup === 'proximas' ? 'Próximas sesiones' : 'Programas anteriores'} {...overlayCloseProps(() => setPopup(null))}>
          <div className="el__modal hs__modal" onClick={e => e.stopPropagation()}>
            <div className="wa__header">
              <h2 className="wa__title">{popup === 'proximas' ? 'Próximas sesiones' : 'Programas anteriores'}</h2>
              <button type="button" className="wa__close" aria-label="Cerrar" onClick={() => setPopup(null)}><X size={18} /></button>
            </div>
            <div className="hs__modal-body">
              <ul className="hs__list">
                {popup === 'proximas'
                  ? upcoming.map(a => <UpRow key={a.id} a={a} todayKey={todayKey} onClick={() => { setPopup(null); openAssignment(a); }} />)
                  : previous.map(pa => <PrevRow key={pa.id} pa={pa} name={progName(pa)} range={progRange(pa)}
                    onClick={() => { const p = programs.find(x => String(x.id) === String(pa.programId)); if (p) { setPopup(null); setPreview({ program: p, pa }); } }} />)}
              </ul>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <AssignmentDetailModal event={detail} onClose={() => setDetail(null)}
          onRescheduleClick={(ev) => { setDetail(null); setResched(ev); }} />
      )}
      {resched && (
        <RescheduleModal event={resched} onClose={() => setResched(null)}
          onSave={async (id, date) => { await storage.rescheduleWorkoutAssignment(id, date); toast.success('Sesión reprogramada'); setResched(null); refresh(); }} />
      )}
      {assignDate && (
        <WorkoutAssignmentModal initialDate={assignDate} clientId={client.id}
          onClose={() => setAssignDate(null)} onSave={() => { setAssignDate(null); refresh(); }} />
      )}
      {preview && (
        <ProgramPreviewModal program={preview.program} activeAssignments={preview.pa?.status === 'active' ? 1 : 0}
          onClose={() => setPreview(null)}
          onCancel={preview.pa?.status === 'active' ? () => { setPreview(null); setCancelling({ programName: preview.program.name, assignments: [preview.pa] }); } : undefined} />
      )}
      {assignProgram && (
        <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-label="Asignar programa" {...overlayCloseProps(() => setAssignProgram(false))}>
          <div className="el__modal hs__modal" onClick={e => e.stopPropagation()}>
            <div className="wa__header">
              <h2 className="wa__title">Elige un programa</h2>
              <button type="button" className="wa__close" aria-label="Cerrar" onClick={() => setAssignProgram(false)}><X size={18} /></button>
            </div>
            <div className="hs__modal-body">
              {programs.length === 0 ? <p className="hs__muted">Aún no hay programas creados.</p> : (
                <ul className="hs__list">
                  {programs.map(p => (
                    <li key={p.id}><button type="button" className="hs__row hs__row--prog" onClick={() => { setAssignProgram(false); setAssignProgId(p.id); }}>
                      <span className="hs__name">{p.name}</span>
                      <span className="hs__info">{p.durationWeeks || (p.weeks || []).length} sem.</span>
                    </button></li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
      {assignProgId && (
        <ProgramAssignmentModal programId={assignProgId} initialClientId={client.id}
          onClose={() => setAssignProgId(null)} onSave={() => { setAssignProgId(null); refresh(); }} />
      )}
      {cancelling && (
        <ProgramCancelModal programName={cancelling.programName} assignments={cancelling.assignments} clients={[client]}
          onClose={() => setCancelling(null)} onDone={refresh} />
      )}
    </div>
  );
}

function DoneInfo({ ev }) {
  const [res, setRes] = useState(null);
  useEffect(() => {
    if (ev.status !== 'completed' && ev.type !== 'free_session') return;
    let off = false;
    storage.getWorkoutResults(ev.clientId).then(list => {
      if (off) return;
      setRes(list.find(r => r.id === ev.resultId) || null);
    }).catch(() => {});
    return () => { off = true; };
  }, [ev.id, ev.resultId, ev.clientId, ev.status, ev.type]);
  const bits = [];
  if (ev.rpe != null) bits.push(`RPE ${ev.rpe}`);
  if (res?.durationMinutes) bits.push(`${res.durationMinutes} min`);
  if (res && hasDiscomfort(res)) bits.push(discomfortSummary(res));
  return bits.length ? <span className="hs__info">{bits.join(' · ')}</span> : null;
}

function UpRow({ a, todayKey, onClick }) {
  const st = sessionState({ status: a.status, date: keyOf(a) }, todayKey);
  return (
    <li><button type="button" className="hs__row" onClick={onClick}>
      <span className="hs__dot" style={{ background: SESSION_STATES[st]?.color }} aria-hidden="true" />
      <span className="hs__date">{formatDayKey(keyOf(a))}</span>
      <span className="hs__name">{a.plannedSnapshot?.name || 'Sesión'}</span>
      <span className="hs__state" style={{ color: SESSION_STATES[st]?.text }}>{SESSION_STATES[st]?.label}</span>
    </button></li>
  );
}

function PrevRow({ pa, name, range, onClick }) {
  const pct = Number(pa.progressPercentage) || 0;
  return (
    <li><button type="button" className="hs__row hs__row--prog" onClick={onClick}>
      <span className="hs__name">{name}</span>
      <span className="hs__info">{pa.startDate ? formatDayKey(pa.startDate) : '—'} → {range.end ? formatDayKey(range.end) : '—'}</span>
      <span className="hs__state">{pa.status === 'cancelled' ? 'Cancelado' : `${pct} %`}</span>
    </button></li>
  );
}
