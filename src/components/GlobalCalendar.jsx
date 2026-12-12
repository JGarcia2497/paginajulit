import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { storage } from '../services/storage';
import { useAuth } from '../contexts/AuthProvider';
import { toDateKey } from '../utils/dateUtils';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useStoredState } from '../hooks/useStoredState';
import PageHeader from './ui/PageHeader';
import FilterSelect from './ui/FilterSelect';
import SessionCalendar from './calendar/SessionCalendar';
import { useSessionActions } from './calendar/useSessionActions';
import WorkoutAssignmentModal from './WorkoutAssignmentModal';
import { visibleDays } from './today/todayUtils';
import { Plus } from 'lucide-react';
import { useHolidays } from '../hooks/useHolidays';
import { loadGroupCatalog, clientInGroup, buildGroupOptions, groupDisplayName } from '../utils/clientGroups';
import './Agenda.css';

/* Agenda (/coach/schedule): el mismo calendario que Hoy, con filtros de
   cliente y grupo. En escritorio ocupa todo el alto de la pantalla (cada día
   enseña las sesiones que le caben y "+N más" abre el día). Las sesiones se
   reprograman arrastrándolas a otro día o desde su menú. */
export default function GlobalCalendar() {
  const { userProfile } = useAuth();
  const isOwner = userProfile?.role === 'owner';
  const isMobile = useMediaQuery('(max-width: 640px)');
  const todayKey = toDateKey(new Date());

  const [anchor, setAnchor] = useState(() => new Date());
  const [view, setView] = useStoredState('julit.agenda.vista', 'month');
  const [clients, setClients] = useState([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [groupId, setGroupId] = useState(null);
  const [catalog, setCatalog] = useState({ groups: [], subgroups: [] });
  const [cal, setCal] = useState({ status: 'loading', events: [], error: '' });
  const [quickAssignDate, setQuickAssignDate] = useState(null);
  const calRequest = useRef(0);
  const synced = useRef(false);

  const loadCalendar = useCallback(async () => {
    const req = ++calRequest.current;
    setCal(prev => ({ ...prev, status: 'loading', error: '' }));
    try {
      const days = visibleDays(anchor, view);
      const cls = await storage.getClients();
      if (req === calRequest.current) setClients(cls);
      // Marcar como perdidas las vencidas (una vez por visita). Si falla, el
      // calendario se pinta igual.
      if (!synced.current) {
        synced.current = true;
        try { await storage.syncMissedAssignments(); } catch (err) { console.error(err); }
      }
      const events = await storage.getCalendarEvents({
        startDate: days[0],
        endDate: days[days.length - 1],
        clients: cls,
        includeCoachInfo: isOwner,
      });
      if (req === calRequest.current) setCal({ status: 'ready', events, error: '' });
    } catch (err) {
      console.error(err);
      if (req === calRequest.current) setCal(prev => ({ ...prev, status: 'error', error: err.message || '' }));
    }
  }, [anchor, view, isOwner]);

  useEffect(() => { loadCalendar(); }, [loadCalendar]);

  useEffect(() => {
    let alive = true;
    loadGroupCatalog()
      .then(c => { if (alive) setCatalog({ groups: c.groups || [], subgroups: c.subgroups || [] }); })
      .catch(err => console.error(err));
    return () => { alive = false; };
  }, []);

  const groupOptions = useMemo(() => buildGroupOptions(catalog.groups, catalog.subgroups).map(o => ({
    value: o.id,
    label: o.isSubgroup ? groupDisplayName(o.id, catalog.groups, catalog.subgroups) : o.name,
  })), [catalog]);

  const clientsById = useMemo(() => new Map(clients.map(c => [String(c.id), c])), [clients]);
  const clientOptions = useMemo(() => clients
    .filter(c => !groupId || clientInGroup(c, groupId, catalog.subgroups))
    .map(c => ({ value: String(c.id), label: `${c.firstName || ''} ${c.lastName || ''}`.trim() }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es')), [clients, groupId, catalog.subgroups]);

  const { holidayOf } = useHolidays();
  const sessionActions = useSessionActions({ onChanged: loadCalendar, holidayOf });

  const shift = (dir) => {
    setAnchor(prev => {
      const d = new Date(prev);
      if (view === 'week') d.setDate(d.getDate() + 7 * dir);
      else d.setMonth(d.getMonth() + dir, 1);
      return d;
    });
  };

  const visibleEvents = useMemo(() => cal.events.filter(ev => {
    if (selectedClientId && String(ev.clientId) !== String(selectedClientId)) return false;
    if (groupId) {
      const c = clientsById.get(String(ev.clientId));
      if (!c || !clientInGroup(c, groupId, catalog.subgroups)) return false;
    }
    return true;
  }), [cal.events, selectedClientId, groupId, clientsById, catalog.subgroups]);

  return (
    <div className="view-container agenda">
      <PageHeader
        title="Agenda"
        className="agenda__header"
        actions={
          <>
            <div className="agenda__filters">
              {groupOptions.length > 0 && (
                <FilterSelect
                  size="sm"
                  value={groupId}
                  onChange={(v) => {
                    setGroupId(v || null);
                    const c = clientsById.get(String(selectedClientId));
                    if (v && c && !clientInGroup(c, v, catalog.subgroups)) setSelectedClientId('');
                  }}
                  options={groupOptions}
                  placeholder="Grupo"
                  ariaLabel="Filtrar por grupo"
                  searchPlaceholder="Buscar grupo…"
                />
              )}
              <FilterSelect
                size="sm"
                value={selectedClientId || null}
                onChange={(v) => setSelectedClientId(v || '')}
                options={clientOptions}
                placeholder="Cliente"
                ariaLabel="Filtrar por cliente"
                searchPlaceholder="Buscar cliente…"
              />
            </div>
            <button type="button" className="ph__btn" onClick={() => setQuickAssignDate(todayKey)}>
              <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
              Asignar sesión
            </button>
          </>
        }
      />

      <SessionCalendar
        anchor={anchor}
        view={view}
        todayKey={todayKey}
        events={visibleEvents}
        status={cal.status}
        error={cal.error}
        asList={isMobile}
        fill={!isMobile}
        onPrev={() => shift(-1)}
        onNext={() => shift(1)}
        onToday={() => setAnchor(new Date())}
        onViewChange={setView}
        onEventClick={sessionActions.openMenu}
        holidayOf={holidayOf}
        onRetry={loadCalendar}
        draggable={!isMobile}
        onDropEvent={(ev, d) => sessionActions.moveSession(ev, d).catch(() => {})}
      />

      {sessionActions.layer}

      {quickAssignDate && (
        <WorkoutAssignmentModal
          initialDate={quickAssignDate}
          clientId={selectedClientId || null}
          onClose={() => setQuickAssignDate(null)}
          onSave={async () => {
            setQuickAssignDate(null);
            await loadCalendar();
          }}
        />
      )}
    </div>
  );
}
