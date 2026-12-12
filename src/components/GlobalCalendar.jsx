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

/* Agenda (/coach/schedule): el mismo calendario que Hoy, con filtros. Las
   sesiones se reprograman arrastrándolas a otro día o desde su menú. */
export default function GlobalCalendar() {
  const { userProfile } = useAuth();
  const isOwner = userProfile?.role === 'owner';
  const isMobile = useMediaQuery('(max-width: 640px)');
  const todayKey = toDateKey(new Date());

  const [anchor, setAnchor] = useState(() => new Date());
  const [view, setView] = useStoredState('julit.agenda.vista', 'month');
  const [clients, setClients] = useState([]);
  const [selectedClientId, setSelectedClientId] = useState('');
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

  const visibleEvents = useMemo(() => (
    selectedClientId ? cal.events.filter(ev => String(ev.clientId) === String(selectedClientId)) : cal.events
  ), [cal.events, selectedClientId]);

  return (
    <div className="view-container cal__page">
      <PageHeader
        title="Agenda"
        actions={
          <button type="button" className="ph__btn" onClick={() => setQuickAssignDate(todayKey)}>
            <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
            Asignar sesión
          </button>
        }
      >
        <div className="agenda__filters">
          <FilterSelect
            value={selectedClientId || null}
            onChange={(v) => setSelectedClientId(v || '')}
            options={clients.map(c => ({ value: String(c.id), label: `${c.firstName || ''} ${c.lastName || ''}`.trim() }))}
            placeholder="Cliente"
            ariaLabel="Filtrar por cliente"
            searchPlaceholder="Buscar cliente…"
          />
        </div>
      </PageHeader>

      <SessionCalendar
        anchor={anchor}
        view={view}
        todayKey={todayKey}
        events={visibleEvents}
        status={cal.status}
        error={cal.error}
        asList={isMobile}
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
