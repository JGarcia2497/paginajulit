import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { storage } from '../../services/storage';
import { useAuth } from '../../contexts/AuthProvider';
import { toast } from '../../utils/toast';
import { toDateKey } from '../../utils/dateUtils';
import { coachFeedbackOf, hasDiscomfort, isReviewed } from '../../utils/workoutResult';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import AssignmentDetailModal from '../AssignmentDetailModal';
import { RescheduleModal } from '../RescheduleModal';
import TodayCalendar from './TodayCalendar';
import { ReviewCard, DiscomfortCard, MissedCard, AdherenceCard } from './TodayCards';
import { visibleDays, addDaysKey, clientFullName, resultDayKey, formatLongDay } from './todayUtils';
import { useNavigate } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import PageHeader from '../ui/PageHeader';
import './Today.css';

const capitalize = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/* Pantalla "Hoy" (/coach/today), la de entrada del entrenador.
   Izquierda: calendario de todos sus deportistas. Derecha: lo que pide
   atención (por revisar, molestias, perdidas, adherencia).
   Datos: fichas + asignaciones y resultados de los últimos 30 días (para las
   tarjetas) y el tramo visible del calendario, todo con consultas acotadas
   por fecha en Firestore y lanzadas en paralelo. */
export default function TodayDashboard() {
  const { userProfile } = useAuth();
  const reviewerName = userProfile?.fullName || userProfile?.email || '';
  const isMobile = useMediaQuery('(max-width: 640px)');
  const todayKey = toDateKey(new Date());
  const navigate = useNavigate();

  // ── Fichas (compartidas por calendario y tarjetas) ──
  const clientsPromise = useRef(null);
  const loadClients = useCallback(() => {
    clientsPromise.current = storage.getClients();
    return clientsPromise.current;
  }, []);

  // ── Actividad reciente (tarjetas) ──
  const [recent, setRecent] = useState({ state: 'loading' });
  const loadRecent = useCallback(async () => {
    setRecent({ state: 'loading' });
    const [clientsRes, activity] = await Promise.all([
      (clientsPromise.current || loadClients()).then(v => ({ ok: true, v }), e => ({ ok: false, e })),
      storage.getRecentActivity(30)
    ]);
    if (!clientsRes.ok) clientsPromise.current = null; // reintentar la próxima vez
    setRecent({
      state: 'ready',
      clients: clientsRes,
      assignments: activity.assignments,
      results: activity.results
    });
  }, [loadClients]);

  // ── Calendario ──
  const [anchor, setAnchor] = useState(() => new Date());
  const [view, setView] = useState('week');
  const [cal, setCal] = useState({ status: 'loading', events: [], error: '' });
  const calRequest = useRef(0);
  const loadCalendar = useCallback(async () => {
    const req = ++calRequest.current;
    setCal(prev => ({ ...prev, status: 'loading', error: '' }));
    try {
      const days = visibleDays(anchor, view);
      const cls = await (clientsPromise.current || loadClients());
      const events = await storage.getCalendarEvents({
        startDate: days[0],
        endDate: days[days.length - 1],
        clients: cls,
        includeCoachInfo: false
      });
      if (req === calRequest.current) setCal({ status: 'ready', events, error: '' });
    } catch (err) {
      console.error(err);
      if (req === calRequest.current) setCal(prev => ({ ...prev, status: 'error', error: err.message || '' }));
    }
  }, [anchor, view, loadClients]);

  useEffect(() => {
    loadClients();
    loadRecent();
  }, [loadClients, loadRecent]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const shift = (dir) => {
    setAnchor(prev => {
      const d = new Date(prev);
      if (view === 'week') d.setDate(d.getDate() + 7 * dir);
      else d.setMonth(d.getMonth() + dir, 1);
      return d;
    });
  };

  // ── Datos de las tarjetas ──
  const derived = useMemo(() => {
    if (recent.state !== 'ready') return null;
    const clientsOk = recent.clients.ok;
    const clientList = clientsOk ? recent.clients.v : [];
    // Solo los deportistas que ve este usuario (el coach, los suyos).
    const byId = new Map(clientList.map(c => [String(c.id), c]));
    const mine = (cid) => byId.has(String(cid));
    const nameOf = (cid) => clientFullName(byId.get(String(cid)));

    const asg = recent.assignments;
    const res = recent.results;
    const asgOk = asg.status === 'fulfilled';
    const resOk = res.status === 'fulfilled';
    const assignments = asgOk ? asg.value.filter(a => mine(a.clientId)) : [];
    const results = resOk ? res.value.filter(r => mine(r.clientId)) : [];
    const asgById = new Map(assignments.map(a => [String(a.id), a]));

    const titleOf = (r) => {
      if (!r.assignmentId && !r.workoutAssignmentId) return r.freeSessionTitle || 'Sesión libre';
      return asgById.get(String(r.assignmentId || r.workoutAssignmentId))?.plannedSnapshot?.name || 'Sesión';
    };
    const resultItem = (r) => ({ result: r, clientId: r.clientId, clientName: nameOf(r.clientId), title: titleOf(r), dayKey: resultDayKey(r) });
    const byDateDesc = (a, b) => (b.dayKey || '').localeCompare(a.dayKey || '');

    const weekAgo = addDaysKey(todayKey, -7);
    const errResults = !clientsOk ? recent.clients.e?.message : (!resOk ? res.reason?.message : '');
    const errAssignments = !clientsOk ? recent.clients.e?.message : (!asgOk ? asg.reason?.message : '');

    const toReview = results
      .filter(r => r.status === 'submitted' && !coachFeedbackOf(r) && !isReviewed(r))
      .map(resultItem).sort(byDateDesc);

    const discomforts = results
      .filter(r => r.status === 'submitted' && hasDiscomfort(r))
      .map(resultItem)
      .filter(i => i.dayKey && i.dayKey >= weekAgo)
      .sort(byDateDesc);

    const missed = assignments
      .filter(a => a.scheduledAt && a.scheduledAt >= weekAgo && a.scheduledAt < todayKey)
      .filter(a => a.status === 'missed' || a.status === 'pending' || a.status === 'in_progress')
      .map(a => ({ id: a.id, clientId: a.clientId, clientName: nameOf(a.clientId), title: a.plannedSnapshot?.name || 'Sesión', dayKey: a.scheduledAt }))
      .sort(byDateDesc);

    return {
      review: { state: errResults ? 'error' : 'ready', error: errResults, items: toReview },
      discomfort: { state: errResults ? 'error' : 'ready', error: errResults, items: discomforts },
      missed: { state: errAssignments ? 'error' : 'ready', error: errAssignments, items: missed },
      adherence: { state: errAssignments ? 'error' : 'ready', error: errAssignments, assignments, results, nameOf },
    };
  }, [recent, todayKey]);

  const [metrics, setMetrics] = useState(null);
  useEffect(() => {
    if (!derived || derived.adherence.state !== 'ready') { setMetrics(null); return; }
    let cancelled = false;
    const { assignments, results, nameOf } = derived.adherence;
    storage.getComplianceMetrics(30, { assignments, results }).then(m => {
      if (cancelled) return;
      setMetrics({ ...m, clients: m.clients.map(c => ({ ...c, clientName: nameOf(c.clientId) })) });
    });
    return () => { cancelled = true; };
  }, [derived]);

  // Quitar de "Por revisar" al momento lo que se acaba de revisar.
  const [handled, setHandled] = useState(() => new Set());
  const reviewItems = (derived?.review.items || []).filter(i => !handled.has(i.result.id));
  const markHandled = (id) => setHandled(prev => new Set(prev).add(id));

  const handleReply = async (item, text) => {
    try {
      await storage.saveWorkoutFeedback(item.result.id, text, reviewerName);
      markHandled(item.result.id);
      toast.success(`Feedback enviado a ${item.clientName}`);
    } catch (err) {
      toast.error('No se pudo enviar el feedback: ' + err.message);
    }
  };

  const handleMarkSeen = async (item) => {
    try {
      await storage.markWorkoutResultReviewed(item.result.id, reviewerName);
      markHandled(item.result.id);
      toast.success('Sesión marcada como vista');
    } catch (err) {
      toast.error('No se pudo marcar como vista: ' + err.message);
    }
  };

  // ── Detalle y reprogramar ──
  const [detailEvent, setDetailEvent] = useState(null);
  const [rescheduleEvent, setRescheduleEvent] = useState(null);
  const handleRescheduleSave = async (assignmentId, newDate) => {
    await storage.rescheduleWorkoutAssignment(assignmentId, newDate);
    toast.success('Sesión reprogramada');
    setRescheduleEvent(null);
    setDetailEvent(null);
    loadCalendar();
    loadRecent();
  };

  const loadingBlock = { state: 'loading', items: [] };
  const block = (key) => derived ? derived[key] : loadingBlock;

  return (
    <section className="today" aria-labelledby="today-title">
      <PageHeader
        title="Hoy"
        titleId="today-title"
        subtitle={capitalize(formatLongDay(todayKey))}
        actions={
          <button type="button" className="ph__btn" onClick={() => navigate('/coach/schedule')}>
            <CalendarDays size={16} strokeWidth={2} aria-hidden="true" />
            Abrir agenda
          </button>
        }
      />

      <div className="today__layout">
        <div className="today__main">
          <TodayCalendar
            anchor={anchor}
            view={view}
            todayKey={todayKey}
            events={cal.events}
            status={cal.status}
            error={cal.error}
            asList={isMobile}
            onPrev={() => shift(-1)}
            onNext={() => shift(1)}
            onToday={() => setAnchor(new Date())}
            onViewChange={setView}
            onEventClick={setDetailEvent}
            onRetry={loadCalendar}
          />
        </div>

        <aside className="today__side" aria-label="Pendiente de atención">
          <ReviewCard {...block('review')} items={reviewItems} todayKey={todayKey}
            onReply={handleReply} onMarkSeen={handleMarkSeen} onRetry={loadRecent} />
          <DiscomfortCard {...block('discomfort')} todayKey={todayKey} onRetry={loadRecent} />
          <MissedCard {...block('missed')} todayKey={todayKey} onRetry={loadRecent} />
          <AdherenceCard
            state={!derived ? 'loading' : derived.adherence.state === 'error' ? 'error' : (metrics ? 'ready' : 'loading')}
            error={derived?.adherence.error}
            metrics={metrics}
            onRetry={loadRecent}
          />
        </aside>
      </div>

      {detailEvent && (
        <AssignmentDetailModal
          event={detailEvent}
          readOnly={false}
          onClose={() => setDetailEvent(null)}
          onRescheduleClick={(ev) => setRescheduleEvent(ev)}
        />
      )}
      {rescheduleEvent && (
        <RescheduleModal
          event={rescheduleEvent}
          onClose={() => setRescheduleEvent(null)}
          onSave={handleRescheduleSave}
        />
      )}
    </section>
  );
}
