import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { storage } from '../../services/storage';
import { toDateKey, formatDayKey } from '../../utils/dateUtils';
import { sessionState, SESSION_STATES } from '../../utils/sessionStatus';
import { mondayOf } from '../../utils/programSessions';
import { discomfortSummary, hasDiscomfort } from '../../utils/workoutResult';
import { overlayCloseProps } from '../../utils/overlayClose';
import { toast } from '../../utils/toast';
import { programWeekOf } from '../../utils/programView';
import { usePageTop } from '../../hooks/usePageTop';
import { endKey } from '../ClientPrograms';
import { formatShortDay } from '../today/todayUtils';
import DayPopover from '../calendar/DayPopover';
import SegmentedControl from '../ui/SegmentedControl';
import AssignmentDetailModal from '../AssignmentDetailModal';
import { personActionsFor, usePersonSession } from '../calendar/usePersonSession';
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

// Cómo se llaman aquí los estados y su fondo suave en el calendario.
const STATES = [
  ['completed', 'Hecha'],
  ['scheduled', 'Programada'],
  ['missed', 'No hecha'],
  ['cancelled', 'Cancelada'],
];
const STATE_LABEL = Object.fromEntries(STATES);

// Alto de una línea de sesión (con su hueco) y del número del día, en px:
// tienen que coincidir con history.css.
const LINE_H = 18;
const HEAD_H = 18;

const keyOf = (a) => (a?.scheduledAt || '').split('T')[0];
const shortRange = (key) => (key ? formatShortDay(key).replace(/^[^ ]+ /, '') : '—');

/* Historial y programas de la ficha (fase 16): el mes entero a la izquierda,
   con el nombre de cada sesión, y a la derecha el programa actual, las próximas
   sesiones y los programas anteriores. A 1280×550 se ve sin scroll. */
export default function ClientHistory({ client, listView = null, onChanged }) {
  const todayKey = toDateKey(new Date());
  const [view, setView] = useState('calendario');
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [filter, setFilter] = useState('todas');
  const [dayOpen, setDayOpen] = useState(null);   // { key, rect }: ventanita del día
  const [activeIdx, setActiveIdx] = useState(0);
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

  const progName = useCallback((pa) => programs.find(p => String(p.id) === String(pa.programId))?.name || pa.plannedSnapshot?.name || 'Programa eliminado', [programs]);
  const progRange = useCallback((pa) => {
    const prog = programs.find(p => String(p.id) === String(pa.programId));
    return { start: mondayOf(pa.startDate) || pa.startDate, end: pa.endDate || endKey(pa.startDate, prog?.durationWeeks) };
  }, [programs]);

  // Puede haber más de un programa en marcha: se pasa de uno a otro con flechas.
  const actives = useMemo(() => (pas || []).filter(p => p.status === 'active')
    .sort((a, b) => String(a.startDate || '').localeCompare(String(b.startDate || ''))), [pas]);
  const active = actives[Math.min(activeIdx, actives.length - 1)] || null;
  const previous = useMemo(() => (pas || []).filter(p => p.status !== 'active')
    .sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || ''))), [pas]);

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

  // Cuántas líneas de sesión caben enteras en cada casilla.
  const daysRef = useRef(null);
  const weeksInMonth = cells.length / 7;
  const [fit, setFit] = useState(1);
  const ready = assignments !== null && pas !== null;
  useLayoutEffect(() => {
    const el = daysRef.current;
    if (!el) return undefined;
    const measure = () => {
      const row = el.firstElementChild?.getBoundingClientRect().height || 0;
      setFit(Math.max(1, Math.floor((row - 2 - HEAD_H) / LINE_H)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready, view, weeksInMonth]);

  const rootRef = useRef(null);
  const top = usePageTop(rootRef);
  const closeDay = useCallback(() => setDayOpen(null), []);

  const now = new Date();
  const tomorrowKey = toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const monthLabel = `${month.toLocaleDateString('es-ES', { month: 'long' })} ${month.getFullYear()}`;

  const person = usePersonSession({ onChanged: () => refresh() });
  const openEvent = (ev) => setDetail(ev);
  const openAssignment = (a) => setDetail({
    id: `wa-${a.id}`, type: 'workout', date: keyOf(a), title: a.plannedSnapshot?.name || 'Sesión',
    clientId: client.id, clientName: `${client.firstName || ''} ${client.lastName || ''}`.trim(),
    status: a.status, assignmentId: a.id, scheduledAt: keyOf(a), programAssignmentId: a.programAssignmentId || null,
    teamAssignmentId: a.teamAssignmentId || null, teamSessionId: a.teamSessionId || null, teamChanged: a.teamChanged || null, teamDate: a.teamDate || null,
  });

  const stateDot = (st) => <span className="hs__dot" style={{ background: SESSION_STATES[st]?.color }} aria-hidden="true" />;

  const activeSessions = active ? (assignments || []).filter(a => String(a.programAssignmentId) === String(active.id) && a.status !== 'cancelled') : [];
  const count = (st) => activeSessions.filter(a => sessionState({ status: a.status, date: keyOf(a) }, todayKey) === st).length;
  const activeProgram = active ? programs.find(p => String(p.id) === String(active.programId)) : null;
  const weeksTotal = Number(activeProgram?.durationWeeks || active?.plannedSnapshot?.durationWeeks) || 1;
  const weekNow = active ? programWeekOf(active.startDate, todayKey) : null;
  const weekdays = [...new Set(activeSessions.map(a => (new Date(`${keyOf(a)}T00:00:00`).getDay() + 6) % 7))].sort((a, b) => a - b);
  const activeLine = active && [
    weekNow < 1 ? `Empieza el ${formatShortDay(programDays?.start || active.startDate)}` : `Semana ${Math.min(weekNow, weeksTotal)} de ${weeksTotal}`,
    programDays && `${shortRange(programDays.start)} → ${shortRange(programDays.end)}`,
    weekdays.length > 0 && `${weekdays.length} día${weekdays.length === 1 ? '' : 's'} (${weekdays.map(d => DAYS[d]).join(', ')})`,
  ].filter(Boolean).join(' · ');

  const viewSwitch = (
    <SegmentedControl size="sm" ariaLabel="Vista del historial" value={view} onChange={(v) => { setDayOpen(null); setView(v); }}
      options={[{ value: 'calendario', label: 'Calendario' }, { value: 'lista', label: 'Lista' }]} />
  );
  const goMonth = (n) => { setDayOpen(null); setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1)); };
  const openDay = (key, el) => setDayOpen({ key, rect: (el.closest('.hs__cell') || el).getBoundingClientRect() });
  const openProgram = (pa) => setPreview({ program: programs.find(x => String(x.id) === String(pa.programId)) || null, pa });

  if (!ready) return <p className="hs__muted" role="status">Cargando historial…</p>;

  return (
    <div className={`hs ${view === 'calendario' ? 'hs--fit' : ''}`} ref={rootRef} style={{ '--hs-top': `${top}px` }}>
      {view === 'lista' ? (
        <>
          <div className="hs__bar hs__bar--list">{viewSwitch}</div>
          {listView}
        </>
      ) : (
        <div className="hs__grid">
          <section className="hs__card hs__cal" aria-label="Calendario">
            <div className="hs__bar">
              <div className="hs__nav">
                <button type="button" className="hs__icon" aria-label="Mes anterior" onClick={() => goMonth(-1)}><ChevronLeft size={15} /></button>
                <span className="hs__month">{monthLabel}</span>
                <button type="button" className="hs__icon" aria-label="Mes siguiente" onClick={() => goMonth(1)}><ChevronRight size={15} /></button>
                <button type="button" className="hs__today" onClick={() => { const d = new Date(); setDayOpen(null); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Hoy</button>
              </div>
              <SegmentedControl size="sm" ariaLabel="Qué sesiones ver" value={filter} onChange={setFilter} options={FILTERS} />
              <div className="hs__legend">{STATES.map(([st, label]) => <span key={st}>{stateDot(st)}{label}</span>)}</div>
              {viewSwitch}
            </div>
            <div className="hs__week" aria-hidden="true">{DAYS.map(d => <span key={d}>{d}</span>)}</div>
            <div className="hs__days" ref={daysRef} style={{ '--weeks': weeksInMonth }}>
              {cells.map((key, i) => {
                if (!key) return <span key={i} className="hs__cell hs__cell--blank" />;
                const evs = byDay[key] || [];
                const inProg = programDays && key >= programDays.start && key <= programDays.end;
                return (
                  <div key={key} className={`hs__cell${inProg ? ' hs__cell--prog' : ''}${key === todayKey ? ' hs__cell--today' : ''}`}>
                    <button type="button" className="hs__day" aria-haspopup="dialog"
                      aria-label={`${formatDayKey(key)}${evs.length ? `, ${evs.length} ${evs.length === 1 ? 'sesión' : 'sesiones'}` : ''}`}
                      onClick={e => openDay(key, e.currentTarget)}>
                      <span>{Number(key.slice(8))}</span>
                      {evs.length > fit && <span className="hs__plus">+{evs.length - fit}</span>}
                    </button>
                    {evs.slice(0, fit).map(ev => {
                      const st = stateOf(ev);
                      return (
                        <button key={ev.id} type="button" className={`hs__ev hs__ev--${st}`} title={`${ev.title} · ${STATE_LABEL[st]}`} onClick={() => openEvent(ev)}>
                          {stateDot(st)}<span>{ev.title}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </section>

          <div className="hs__side">
            <SideCard title="Programa actual" className="hs__now"
              extra={active && (
                <>
                  {actives.length > 1 && (
                    <span className="hs__pager">
                      <button type="button" className="hs__link" aria-label="Programa anterior" disabled={activeIdx <= 0} onClick={() => setActiveIdx(n => n - 1)}><ChevronLeft size={14} /></button>
                      {Math.min(activeIdx, actives.length - 1) + 1}/{actives.length}
                      <button type="button" className="hs__link" aria-label="Programa siguiente" disabled={activeIdx >= actives.length - 1} onClick={() => setActiveIdx(n => n + 1)}><ChevronRight size={14} /></button>
                    </span>
                  )}
                  <button type="button" className="hs__link" onClick={() => openProgram(active)}>Ver</button>
                  <button type="button" className="hs__link" onClick={() => setCancelling({ programName: progName(active), assignments: [active] })}>Desasignar</button>
                </>
              )}>
              {active ? (
                <>
                  <p className="hs__strong" title={progName(active)}>{progName(active)}</p>
                  <p className="hs__muted">{activeLine}</p>
                  <div className="hs__weeks" role="img" aria-label={`Semana ${Math.min(Math.max(weekNow, 0), weeksTotal)} de ${weeksTotal}`}>
                    {Array.from({ length: weeksTotal }, (_, i) => <span key={i} className={i + 1 < weekNow ? 'is-past' : i + 1 === weekNow ? 'is-now' : ''} />)}
                  </div>
                  <p className="hs__muted">{count('completed')} de {activeSessions.length} sesiones hechas · {count('missed')} no hecha{count('missed') === 1 ? '' : 's'}</p>
                </>
              ) : (
                <>
                  <p className="hs__muted">Sin programa asignado</p>
                  <button type="button" className="hs__assign" onClick={() => setAssignProgram(true)}>Asignar programa</button>
                </>
              )}
            </SideCard>

            <SideCard title="Próximas sesiones" className="hs__next"
              extra={upcoming.length > 0 && <button type="button" className="hs__link" onClick={() => setPopup('proximas')}>Ver todas ({upcoming.length})</button>}>
              {upcoming.length === 0 ? <p className="hs__muted">No hay sesiones próximas.</p> : (
                <ul className="hs__lines">
                  {upcoming.slice(0, 4).map(a => (
                    <li key={a.id}><button type="button" className="hs__line" onClick={() => openAssignment(a)}>
                      {stateDot('scheduled')}
                      <span className="hs__line-date">{formatShortDay(keyOf(a))}</span>
                      <span className="hs__line-name">{a.plannedSnapshot?.name || 'Sesión'}</span>
                      <span className="hs__line-info">{keyOf(a) === todayKey ? 'Hoy' : keyOf(a) === tomorrowKey ? 'Mañana' : ''}</span>
                    </button></li>
                  ))}
                </ul>
              )}
            </SideCard>

            <SideCard title="Programas anteriores" className="hs__prev" color="var(--gray-400)"
              extra={previous.length > 0 && <button type="button" className="hs__link" onClick={() => setPopup('anteriores')}>Ver todos ({previous.length})</button>}>
              {previous.length === 0 ? <p className="hs__muted">Todavía no hay programas anteriores.</p> : (
                <ul className="hs__lines">
                  {previous.slice(0, 3).map(pa => {
                    const range = progRange(pa);
                    return (
                      <li key={pa.id}><button type="button" className="hs__line" onClick={() => openProgram(pa)}>
                        <span className="hs__line-name">{progName(pa)}</span>
                        <span className="hs__line-info">{shortRange(range.start)}–{shortRange(range.end)} · <b>{pa.status === 'cancelled' ? 'Cancelado' : `${Number(pa.progressPercentage) || 0} %`}</b></span>
                      </button></li>
                    );
                  })}
                </ul>
              )}
            </SideCard>
          </div>
        </div>
      )}

      {dayOpen && (
        <DayPopover day={dayOpen.key} rect={dayOpen.rect} onClose={closeDay}>
          {(byDay[dayOpen.key] || []).length === 0 && <p className="hs__muted hs__pop-empty">Sin sesiones este día.</p>}
          <ul className="hs__list">
            {(byDay[dayOpen.key] || []).map(ev => {
              const st = stateOf(ev);
              return (
                <li key={ev.id}>
                  <button type="button" className="hs__pop-row" onClick={() => { closeDay(); openEvent(ev); }}>
                    <span className="hs__pop-name">{stateDot(st)}<span>{ev.title}</span></span>
                    <span className="hs__pop-info"><span style={{ color: SESSION_STATES[st]?.text }}>{STATE_LABEL[st]}</span><DoneInfo ev={ev} /></span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="hs__pop-add" onClick={() => { const d = dayOpen.key; closeDay(); setAssignDate(d); }}>Asignar sesión este día</button>
        </DayPopover>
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
                    onClick={() => { setPopup(null); openProgram(pa); }} />)}
              </ul>
            </div>
          </div>
        </div>
      )}

      {detail && (
        <AssignmentDetailModal event={detail} onClose={() => setDetail(null)} personActions={personActionsFor(detail, person)}
          onRescheduleClick={(ev) => { setDetail(null); setResched(ev); }} />
      )}
      {person.layer}
      {resched && (
        <RescheduleModal event={resched} onClose={() => setResched(null)}
          onSave={async (id, date) => { await storage.rescheduleWorkoutAssignment(id, date); toast.success('Sesión reprogramada'); setResched(null); refresh(); }} />
      )}
      {assignDate && (
        <WorkoutAssignmentModal initialDate={assignDate} clientId={client.id}
          onClose={() => setAssignDate(null)} onSave={() => { setAssignDate(null); refresh(); }} />
      )}
      {preview && (
        <ProgramPreviewModal program={preview.program} assignment={preview.pa} client={client}
          onClose={() => setPreview(null)}
          onCancel={preview.pa?.status === 'active' ? () => { setPreview(null); setCancelling({ programName: progName(preview.pa), assignments: [preview.pa] }); } : undefined} />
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

function SideCard({ title, extra, color = 'var(--accent)', className = '', children }) {
  return (
    <section className={`hs__card ${className}`} aria-label={title}>
      <header className="hs__head">
        <span className="hs__mark" style={{ background: color }} aria-hidden="true" />
        <h3 className="hs__title">{title}</h3>
        {extra}
      </header>
      {children}
    </section>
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
  return bits.length ? <span className="hs__info"> · {bits.join(' · ')}</span> : null;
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
