import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { storage } from '../../services/storage';
import { useAuth } from '../../contexts/AuthProvider';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useStoredState } from '../../hooks/useStoredState';
import { useViewState } from '../../hooks/useViewState';
import { useHolidays } from '../../hooks/useHolidays';
import { toDateKey } from '../../utils/dateUtils';
import { SESSION_STATES, SESSION_STATE_ORDER, isReschedulable } from '../../utils/sessionStatus';
import { loadGroupCatalog, clientInGroup, buildGroupOptions, groupDisplayName } from '../../utils/clientGroups';
import FilterSelect from '../ui/FilterSelect';
import SegmentedControl from '../ui/SegmentedControl';
import WorkoutAssignmentModal from '../WorkoutAssignmentModal';
import DayPopover from './DayPopover';
import PlannerView from './PlannerView';
import CardsView from './CardsView';
import TeamCard from './TeamCard';
import { useSessionActions } from './useSessionActions';
import { RANGES, VIEWS, rangeDays, shiftAnchor, rangeTitle } from './calendarRange';
import { eventState, clientFullName, parseKey, formatLongDay, STATE_LABELS } from '../today/todayUtils';
import { isActiveClient, currentProgram } from '../today/planning';
import { isTrackedClient } from '../../utils/clientState';
import { groupTeamEvents, teamInGroupFilter } from '../../utils/teamEvents';
import { subscribeTeams } from '../../services/teamSync';
import './TeamCalendar.css';

const normalize = (t) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* Calendario compartido de Hoy y Agenda: todos los clientes del entrenador,
   con dos vistas (Clientes: una fila por cliente; Calendario: una columna
   por día) y tres rangos (3 días, 7 días, Mes). Lleva dentro los controles,
   los filtros, el menú de cada sesión (abrir, reprogramar, cancelar), el
   arrastrar para reprogramar y "Asignar sesión" desde una celda vacía.
   - storageKey: dónde se recuerdan vista y rango (uno por pantalla).
   - defaults: { view, range } si aún no hay nada recordado.
   - fill: ocupa todo el alto de su contenedor (Agenda).
   - clientFilter: 'search' (cuadro de búsqueda) o 'select' (desplegable).
   - getClients: cómo pedir las fichas (Hoy comparte la consulta).
   - onChanged: se llama tras cualquier cambio (para recargar tarjetas).
   - deletedIds: asignaciones borradas fuera del calendario (tarjetas de Hoy),
     para quitarlas ya mientras se recarga. */
export default function TeamCalendar({
  storageKey, defaults = { view: 'planner', range: '7d' }, fill = false, clientFilter = 'search',
  getClients = () => storage.getClients(), syncMissed = false, onChanged, reloadToken = 0, deletedIds = null,
}) {
  const { userProfile } = useAuth();
  const isOwner = userProfile?.role === 'owner';
  const isMobile = useMediaQuery('(max-width: 640px)');
  const todayKey = toDateKey(new Date());

  const [prefs, setPrefs] = useStoredState(storageKey, () => ({
    ...defaults,
    range: window.matchMedia?.('(max-width: 640px)').matches ? '3d' : defaults.range,
  }));
  const view = VIEWS.some(v => v.value === prefs?.view) ? prefs.view : defaults.view;
  const range = RANGES.some(r => r.value === prefs?.range) ? prefs.range : defaults.range;
  const setView = (v) => setPrefs({ view: v, range });
  const setRange = (r) => setPrefs({ view, range: r });

  const [anchor, setAnchor] = useViewState(`${storageKey}.fecha`, todayKey, { perEntry: true });
  const [clients, setClients] = useState(null);
  const [events, setEvents] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [programData, setProgramData] = useState({ pas: [], programs: [] });
  const [catalog, setCatalog] = useState({ groups: [], subgroups: [] });
  const [groupId, setGroupId] = useViewState(`${storageKey}.grupo`, null);
  const [query, setQuery] = useViewState(`${storageKey}.busqueda`, '');
  const [clientId, setClientId] = useViewState(`${storageKey}.cliente`, null);
  const [assign, setAssign] = useState(null); // { clientId, date }
  const [dayOpen, setDayOpen] = useState(null); // { day, rect }
  const request = useRef(0);
  const synced = useRef(false);
  const clientsRef = useRef(null);

  const days = useMemo(() => rangeDays(anchor, view, range), [anchor, view, range]);
  const { holidayOf } = useHolidays();

  const load = useCallback(async () => {
    const req = ++request.current;
    setStatus(prev => (prev === 'ready' ? 'refreshing' : 'loading'));
    setError('');
    try {
      if (syncMissed && !synced.current) {
        synced.current = true;
        try { await storage.syncMissedAssignments(); } catch (err) { console.error(err); }
      }
      const cls = await (clientsRef.current || (clientsRef.current = Promise.resolve(getClients())));
      const [evs, pa, progs] = await Promise.all([
        storage.getCalendarEvents({ startDate: days[0], endDate: days[days.length - 1], clients: cls, includeCoachInfo: isOwner }),
        view === 'planner' ? storage.getProgramAssignments().catch(() => []) : Promise.resolve(null),
        view === 'planner' ? storage.getPrograms().catch(() => []) : Promise.resolve(null),
      ]);
      if (req !== request.current) return;
      setClients(cls);
      setEvents(evs);
      if (pa) setProgramData({ pas: pa, programs: progs || [] });
      setStatus('ready');
    } catch (err) {
      console.error(err);
      clientsRef.current = null;
      if (req === request.current) { setStatus('error'); setError(err.message || ''); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, view, isOwner, syncMissed]);

  useEffect(() => { load(); }, [load, reloadToken]);
  // Si la puesta al día de los equipos ha cambiado algo, se ve sin recargar.
  useEffect(() => subscribeTeams(() => load()), [load]);
  useEffect(() => {
    let alive = true;
    loadGroupCatalog().then(c => { if (alive) setCatalog({ groups: c.groups || [], subgroups: c.subgroups || [] }); }).catch(console.error);
    return () => { alive = false; };
  }, []);

  const reload = useCallback((info) => {
    clientsRef.current = null;
    // Lo borrado desaparece ya, sin esperar a la recarga.
    if (info?.deletedId) setEvents(prev => prev && prev.filter(ev => String(ev.assignmentId) !== info.deletedId));
    load();
    onChanged?.(info);
  }, [load, onChanged]);
  const actions = useSessionActions({ onChanged: reload, holidayOf });

  // ── Filtros ──
  const groupOptions = useMemo(() => buildGroupOptions(catalog.groups, catalog.subgroups).map(o => ({
    value: o.id, label: o.isSubgroup ? groupDisplayName(o.id, catalog.groups, catalog.subgroups) : o.name,
  })), [catalog]);
  const visibleClients = useMemo(() => {
    const q = normalize(query.trim());
    return (clients || []).filter(c => isActiveClient(c) && isTrackedClient(c)).filter(c =>
      (!groupId || clientInGroup(c, groupId, catalog.subgroups))
      && (!clientId || String(c.id) === String(clientId))
      && (!q || normalize(clientFullName(c)).includes(q)));
  }, [clients, groupId, clientId, query, catalog.subgroups]);
  const clientOptions = useMemo(() => (clients || []).filter(c => isActiveClient(c) && isTrackedClient(c))
    .filter(c => !groupId || clientInGroup(c, groupId, catalog.subgroups))
    .map(c => ({ value: String(c.id), label: clientFullName(c) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es')), [clients, groupId, catalog.subgroups]);

  // ── Datos por vista ──
  const items = useMemo(() => {
    if (!events) return null;
    const ids = new Set(visibleClients.map(c => String(c.id)));
    return events.filter(ev => ids.has(String(ev.clientId)) && !deletedIds?.has(String(ev.assignmentId)))
      .map(ev => ({ ...ev, state: eventState(ev, todayKey) })).filter(ev => ev.state);
  }, [events, visibleClients, todayKey, deletedIds]);

  // Vista Calendario: cada asignación de equipo, una entrada (contando a todo
  // el equipo). Al buscar o elegir un cliente salen sus sesiones, sueltas.
  const cardItems = useMemo(() => {
    if (!items || clientId || query.trim()) return items;
    const tracked = new Set((clients || []).filter(c => isActiveClient(c) && isTrackedClient(c)).map(c => String(c.id)));
    const all = events.filter(ev => tracked.has(String(ev.clientId)) && !deletedIds?.has(String(ev.assignmentId)))
      .map(ev => ({ ...ev, state: eventState(ev, todayKey) })).filter(ev => ev.state);
    const nameOf = (id) => [...catalog.groups, ...catalog.subgroups].find(g => String(g.id) === String(id))?.name;
    const { teams } = groupTeamEvents(all, nameOf);
    return [...teams.filter(t => !groupId || teamInGroupFilter(t.teamGroupId, groupId, catalog.subgroups)), ...groupTeamEvents(items).loose];
  }, [items, events, clients, clientId, groupId, query, catalog, todayKey, deletedIds]);

  const byDay = useMemo(() => {
    if (!cardItems) return null;
    const map = new Map();
    for (const ev of cardItems) { if (!map.has(ev.date)) map.set(ev.date, []); map.get(ev.date).push(ev); }
    for (const list of map.values()) {
      list.sort((a, b) => (a.state === 'cancelled') - (b.state === 'cancelled') || (b.type === 'team') - (a.type === 'team') || (a.clientName || '').localeCompare(b.clientName || '', 'es') || (a.title || '').localeCompare(b.title || '', 'es'));
    }
    return map;
  }, [cardItems]);

  const rows = useMemo(() => {
    if (!items || view !== 'planner') return null;
    const per = new Map();
    for (const ev of items) {
      const k = String(ev.clientId);
      if (!per.has(k)) per.set(k, new Map());
      const m = per.get(k);
      if (!m.has(ev.date)) m.set(ev.date, []);
      m.get(ev.date).push(ev);
    }
    return visibleClients.map(c => {
      const bd = per.get(String(c.id)) || new Map();
      for (const list of bd.values()) list.sort((a, b) => (a.state === 'cancelled') - (b.state === 'cancelled') || (a.title || '').localeCompare(b.title || '', 'es'));
      let total = 0;
      for (const list of bd.values()) total += list.filter(s => s.state !== 'cancelled').length;
      return {
        client: c, name: clientFullName(c), byDay: bd, total,
        program: currentProgram(c.id, programData.pas, programData.programs, days[0], days[days.length - 1], todayKey),
      };
    }).sort((a, b) => (a.total > 0) - (b.total > 0) || a.name.localeCompare(b.name, 'es'));
  }, [items, view, visibleClients, programData, days, todayKey]);

  // ── Arrastrar para reprogramar ──
  const [dragEv, setDragEv] = useState(null);
  const [overKey, setOverKey] = useState(null);
  const drag = useMemo(() => {
    const finish = (ev, day) => { setDragEv(null); setOverKey(null); if (ev && ev.date !== day) actions.moveSession(ev, day).catch(() => {}); };
    const target = (key, ok, day) => ({
      onDragOver: (e) => { if (dragEv && ok) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (overKey !== key) setOverKey(key); } },
      onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOverKey(prev => (prev === key ? null : prev)); },
      onDrop: (e) => { if (!dragEv || !ok) return; e.preventDefault(); finish(dragEv, day); },
    });
    return {
      overKey,
      canDrag: (ev) => (ev.type === 'team' ? ev.open > 0 : ev.type === 'workout' && isReschedulable(ev.status)),
      itemProps: (ev) => ({
        onDragStart: (e) => { e.dataTransfer.setData('text/plain', ev.id); e.dataTransfer.effectAllowed = 'move'; setDragEv(ev); },
        onDragEnd: () => { setDragEv(null); setOverKey(null); },
      }),
      cellProps: (cid, day) => target(`${cid}|${day}`, dragEv && String(dragEv.clientId) === String(cid), day),
      dayProps: (day) => target(day, true, day),
    };
  }, [dragEv, overKey, actions]);

  // ── Alto de la vista Mes: lo que queda de ventana bajo la barra de
  // controles, con la página arriba del todo (el resto lo hace el CSS). ──
  const barRef = useRef(null);
  const bodyRef = useRef(null);
  const [bodyTop, setBodyTop] = useState(0);
  useLayoutEffect(() => {
    const measure = () => { if (bodyRef.current) setBodyTop(Math.ceil(bodyRef.current.getBoundingClientRect().top + window.scrollY)); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(barRef.current);
    return () => ro.disconnect();
  }, []);

  const planner = view === 'planner';
  const mode = !planner && isMobile ? 'list' : range === 'month' ? 'month' : 'columns';
  const title = rangeTitle(anchor, view, range, days);
  const inRange = days.includes(todayKey) && (range !== 'month' || planner || parseKey(todayKey).getMonth() === parseKey(anchor).getMonth());
  const prevLabel = range === 'month' && !planner ? 'Mes anterior' : 'Rango anterior';
  const nextLabel = range === 'month' && !planner ? 'Mes siguiente' : 'Rango siguiente';

  return (
    <section className={`tm ${fill ? 'tm--fill' : ''} ${range === 'month' ? 'tm--month' : ''}`} aria-label="Calendario de sesiones">
      <div className="tm__bar" ref={barRef}>
        <SegmentedControl size="sm" ariaLabel="Vista del calendario" options={VIEWS} value={view} onChange={setView} />
        <SegmentedControl size="sm" ariaLabel="Rango del calendario" options={RANGES} value={range} onChange={setRange} />
        <div className="tm__nav">
          <button type="button" className="tm__icon" aria-label={prevLabel} onClick={() => setAnchor(shiftAnchor(anchor, view, range, -1))}><ChevronLeft size={16} strokeWidth={2} aria-hidden="true" /></button>
          <button type="button" className="tm__icon" aria-label={nextLabel} onClick={() => setAnchor(shiftAnchor(anchor, view, range, 1))}><ChevronRight size={16} strokeWidth={2} aria-hidden="true" /></button>
          <h2 className="tm__title" aria-live="polite">{title}</h2>
          <button type="button" className="tm__today" onClick={() => setAnchor(todayKey)} disabled={range === '3d' ? anchor === todayKey : inRange}>Hoy</button>
          <span className={`tm__refreshing ${status === 'refreshing' ? 'tm__refreshing--on' : ''}`} role="status">
            {status === 'refreshing' && <span className="sr-only">Actualizando…</span>}
          </span>
        </div>
        <div className="tm__filters">
          {groupOptions.length > 0 && (
            <FilterSelect size="sm" value={groupId} onChange={(v) => { setGroupId(v || null); setClientId(null); }} options={groupOptions}
              placeholder="Grupo" ariaLabel="Filtrar por grupo" searchPlaceholder="Buscar grupo…" />
          )}
          {clientFilter === 'select' ? (
            <FilterSelect size="sm" value={clientId} onChange={(v) => setClientId(v || null)} options={clientOptions}
              placeholder="Cliente" ariaLabel="Filtrar por cliente" searchPlaceholder="Buscar cliente…" />
          ) : (
            <label className="tm__search">
              <Search size={14} strokeWidth={2.25} aria-hidden="true" />
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente" />
            </label>
          )}
        </div>
        {/* En la misma línea si cabe; si no, una línea de 16 px debajo (CSS) */}
        <ul className="tm__legend" aria-label="Leyenda">
          {SESSION_STATE_ORDER.map(k => (
            <li key={k}><span className="tm__dot" style={{ background: SESSION_STATES[k].color }} aria-hidden="true" />{SESSION_STATES[k].label}</li>
          ))}
          <li><span className="tm__box tm__box--holiday" aria-hidden="true" />Festivo</li>
          <li><span className="tm__box tm__box--weekend" aria-hidden="true" />Fin de semana</li>
          <li><span className="tm__box tm__box--today" aria-hidden="true" />Hoy</li>
        </ul>
      </div>

      <div className={`tm__body ${mode === 'list' ? 'tm__body--list' : ''}`} ref={bodyRef}
        style={{ '--tm-top': `${bodyTop}px`, '--tm-rows': planner ? 5 : days.length / 7 }}>
        {planner ? (
          <PlannerView days={days} rows={rows} compact={range === 'month'} todayKey={todayKey} holidayOf={holidayOf}
            draggable={!isMobile} drag={drag} onOpen={actions.openMenu} onAssign={(cid, d) => setAssign({ clientId: cid, date: d })}
            status={status} error={error} onRetry={reload} />
        ) : (
          <CardsView days={days} byDay={byDay} mode={mode} range={range} todayKey={todayKey} holidayOf={holidayOf}
            draggable={!isMobile} drag={drag} onOpen={actions.openMenu} onMore={(d, rect) => setDayOpen({ day: d, rect })}
            month={parseKey(anchor).getMonth()} status={status} error={error} onRetry={reload} />
        )}
      </div>

      {dayOpen && (
        <DayPopover day={dayOpen.day} rect={dayOpen.rect} holiday={holidayOf?.(dayOpen.day) || null} onClose={() => setDayOpen(null)}>
          <ul className="tcv__cards">
            {(byDay?.get(dayOpen.day) || []).map(ev => (ev.type === 'team' ? (
              <li key={ev.id}>
                <TeamCard ev={ev} onOpen={(e2, r) => { setDayOpen(null); actions.openMenu(e2, r); }} />
              </li>
            ) : (
              <li key={ev.id}>
                <button type="button" className={`tcv__card tcv__card--${ev.state}`} style={{ '--state-color': SESSION_STATES[ev.state]?.color }}
                  onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setDayOpen(null); actions.openMenu(ev, r); }}
                  aria-label={`${ev.clientName}: ${ev.title}. ${STATE_LABELS[ev.state]}. Abrir menú de la sesión (${formatLongDay(ev.date)})`} aria-haspopup="menu">
                  <span className="tcv__card-name">{ev.clientName}</span>
                  <span className="tcv__card-title">{ev.title}</span>
                  <span className="tcv__card-state">{STATE_LABELS[ev.state]}</span>
                </button>
              </li>
            )))}
          </ul>
        </DayPopover>
      )}

      {actions.layer}

      {assign && (
        <WorkoutAssignmentModal clientId={assign.clientId} initialDate={assign.date} onClose={() => setAssign(null)}
          onSave={() => { setAssign(null); reload(); }} />
      )}
    </section>
  );
}

// Para abrir "Asignar sesión" desde fuera con el calendario recargado, ver Today y Agenda.
export { TeamCalendar };
