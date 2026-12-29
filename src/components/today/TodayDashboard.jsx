import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { storage } from '../../services/storage';
import { useAuth } from '../../contexts/AuthProvider';
import { toast } from '../../utils/toast';
import { toDateKey } from '../../utils/dateUtils';
import { coachFeedbackOf, hasDiscomfort, isReviewed } from '../../utils/workoutResult';
import TeamCalendar from '../calendar/TeamCalendar';
import { useSessionActions } from '../calendar/useSessionActions';
import { ReviewCard, DiscomfortCard, MissedCard, AdherenceCard, TrainingTodayCard, TodayCounters } from './TodayCards';
import { lowWellness } from '../../utils/wellness';
import InviteClientDialog from './InviteClientDialog';
import { useStoredState } from '../../hooks/useStoredState';
import { addDaysKey, clientFullName, resultDayKey, formatLongDay } from './todayUtils';
import { assignmentToEvent, isActiveClient } from './planning';
import { isTrackedClient } from '../../utils/clientState';
import WorkoutAssignmentModal from '../WorkoutAssignmentModal';
import { useNavigate } from 'react-router-dom';
import { CalendarPlus, Plus, UserPlus } from 'lucide-react';
import PageHeader from '../ui/PageHeader';
import './Today.css';
import { useHolidays } from '../../hooks/useHolidays';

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
  const todayKey = toDateKey(new Date());
  const navigate = useNavigate();

  // ── Fichas (compartidas por calendario y tarjetas) ──
  const clientsPromise = useRef(null);
  const loadClients = useCallback(() => {
    // Solo clientes Activos: los de pausa o baja no salen en Hoy.
    clientsPromise.current = storage.getClients().then(list => list.filter(isTrackedClient));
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

  // ── Bienestar (check-ins) ──
  const [lowIds, setLowIds] = useState(() => new Set());
  const [checkinReview, setCheckinReview] = useState({ state: 'loading', error: '', items: [] });
  const [checkinHandled, setCheckinHandled] = useState(() => new Set());
  const loadWellness = useCallback(async () => {
    try {
      const cls = await (clientsPromise.current || loadClients());
      const all = await storage.getCheckinsForClients(cls);
      const byClient = new Map();
      all.forEach(c => { const k = String(c.clientId); if (!byClient.has(k)) byClient.set(k, []); byClient.get(k).push(c); });
      // Clientes cuyo último check-in baja de su media: sus check-ins llevan "Bienestar bajo".
      setLowIds(new Set(cls.filter(cl => lowWellness(byClient.get(String(cl.id)) || [])).map(cl => String(cl.id))));
      // Check-ins de las últimas semanas que el entrenador aún no ha visto.
      const since = addDaysKey(todayKey, -30);
      const nameById = new Map(cls.map(c => [String(c.id), clientFullName(c)]));
      setCheckinReview({
        state: 'ready', error: '',
        items: all.filter(c => !c.reviewedAt && c.weekKey >= since)
          .map(c => ({ checkin: c, clientId: c.clientId, clientName: nameById.get(String(c.clientId)) || 'Deportista', dayKey: c.weekKey }))
          .sort((a, b) => b.dayKey.localeCompare(a.dayKey)),
      });
    } catch (err) {
      console.error(err);
      setCheckinReview({ state: 'error', error: err.message || '', items: [] });
    }
  }, [loadClients, todayKey]);
  useEffect(() => { loadWellness(); }, [loadWellness]);

  useEffect(() => {
    loadClients();
    loadRecent();
  }, [loadClients, loadRecent]);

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

  const checkinItems = checkinReview.items.filter(i => !checkinHandled.has(i.checkin.id));
  const handleCheckinReview = async (item, text) => {
    try {
      await storage.reviewCheckin(item.checkin.id, text, reviewerName);
      setCheckinHandled(prev => new Set(prev).add(item.checkin.id));
      toast.success(text ? `Respuesta enviada a ${item.clientName}` : 'Check-in marcado como visto');
    } catch (err) {
      toast.error('No se pudo guardar: ' + err.message);
    }
  };

  // "Por revisar" junta sesiones y check-ins; los check-ins con bienestar bajo van primero.
  const reviewAll = useMemo(() => {
    const ci = checkinItems.map(i => ({ ...i, kind: 'checkin', low: lowIds.has(String(i.clientId)) }));
    const se = reviewItems.map(i => ({ ...i, kind: 'session' }));
    return [...ci, ...se].sort((a, b) => (b.low ? 1 : 0) - (a.low ? 1 : 0) || (b.dayKey || '').localeCompare(a.dayKey || ''));
  }, [checkinItems, reviewItems, lowIds]);
  const reviewState = !derived ? 'loading' : (derived.review.state === 'error' ? 'error' : checkinReview.state === 'loading' ? 'loading' : 'ready');
  const reviewError = derived?.review.error || '';

  const handleMarkSeen = async (item) => {
    try {
      await storage.markWorkoutResultReviewed(item.result.id, reviewerName);
      markHandled(item.result.id);
      toast.success('Sesión marcada como vista');
    } catch (err) {
      toast.error('No se pudo marcar como vista: ' + err.message);
    }
  };

  // ── Sesiones de hoy (para "Hoy entrenan") ──
  const [todayRows, setTodayRows] = useState({ state: 'loading', error: '', items: [] });
  const loadToday = useCallback(async () => {
    try {
      const [cls, assignments] = await Promise.all([
        clientsPromise.current || loadClients(),
        storage.getWorkoutAssignmentsInRange(todayKey, todayKey),
      ]);
      const byId = new Map(cls.filter(isActiveClient).map(c => [String(c.id), c]));
      const items = assignments.filter(a => byId.has(String(a.clientId)))
        .map(a => assignmentToEvent(a, clientFullName(byId.get(String(a.clientId))), todayKey))
        .sort((a, b) => (a.state === 'cancelled') - (b.state === 'cancelled') || a.clientName.localeCompare(b.clientName, 'es'));
      setTodayRows({ state: 'ready', error: '', items });
    } catch (err) {
      console.error(err);
      setTodayRows({ state: 'error', error: err.message || '', items: [] });
    }
  }, [loadClients, todayKey]);
  useEffect(() => { loadToday(); }, [loadToday]);

  // Asignar una sesión desde la cabecera.
  const [assignTarget, setAssignTarget] = useState(null); // { clientId, date }
  const [inviteOpen, setInviteOpen] = useState(false);
  const upcoming = useMemo(() => ({ today: todayRows.items }), [todayRows.items]);

  // Tarjetas plegadas (se recuerdan en el navegador).
  const [folded, setFolded] = useStoredState('julit.hoy.tarjetasPlegadas', []);
  const fold = (id) => ({
    collapsed: folded.includes(id),
    onToggle: () => setFolded(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])),
  });
  const jumpTo = (id) => {
    setFolded(prev => prev.filter(x => x !== id));
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el?.querySelector('.today__card-toggle')?.focus({ preventScroll: true });
      if (el) {
        el.classList.add('today__card--flash');
        setTimeout(() => el.classList.remove('today__card--flash'), 2200);
      }
    });
  };

  // ── Menú de cada sesión: abrir, reprogramar, cancelar ──
  const reloadAll = useCallback(() => { loadRecent(); loadToday(); }, [loadRecent, loadToday]);
  const { holidayOf } = useHolidays();
  const sessionActions = useSessionActions({ onChanged: reloadAll, holidayOf });

  const clientsById = useMemo(() => new Map((recent.state === 'ready' && recent.clients.ok ? recent.clients.v : []).map(c => [String(c.id), c])), [recent]);
  const loadingBlock = { state: 'loading', items: [] };
  const block = (key) => derived ? derived[key] : loadingBlock;

  return (
    <section className="today" aria-labelledby="today-title">
      <PageHeader
        title="Hoy"
        titleId="today-title"
        subtitle={capitalize(formatLongDay(todayKey))}
        actions={
          <>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={() => setInviteOpen(true)} title="Invitar cliente">
              <UserPlus size={16} strokeWidth={2} aria-hidden="true" />
              <span className="ph__btn-label">Invitar cliente</span>
            </button>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={() => navigate('/coach/workouts/sessions?nueva=1')} title="Crear sesión">
              <Plus size={16} strokeWidth={2.25} aria-hidden="true" />
              <span className="ph__btn-label">Crear sesión</span>
            </button>
            <button type="button" className="ph__btn" onClick={() => setAssignTarget({ clientId: null, date: todayKey })}>
              <CalendarPlus size={16} strokeWidth={2} aria-hidden="true" />
              Asignar sesión
            </button>
          </>
        }
      />

      <TodayCounters
        onJump={jumpTo}
        items={[
          { id: 'hoy', label: 'Hoy entrenan', target: 'today-training', color: 'var(--accent-ink)', value: upcoming ? upcoming.today.filter(s => s.state !== 'cancelled').length : null },
          { id: 'rev', label: 'Por revisar', target: 'today-review', color: 'var(--gold)', value: reviewState === 'ready' ? reviewAll.length : null },
          { id: 'mol', label: 'Molestias 7 días', target: 'today-discomfort', color: 'var(--orange)', value: derived && derived.discomfort.state === 'ready' ? derived.discomfort.items.length : null },
          { id: 'per', label: 'Perdidas 7 días', target: 'today-missed', color: 'var(--red)', value: derived && derived.missed.state === 'ready' ? derived.missed.items.length : null },
        ]}
      />

      <TeamCalendar
        storageKey="julit.hoy.calendario"
        defaults={{ view: 'planner', range: '7d' }}
        getClients={() => clientsPromise.current || loadClients()}
        onChanged={reloadAll}
      />

      <div className="today__cards" aria-label="Pendiente de atención">
        <TrainingTodayCard state={todayRows.state} error={todayRows.error}
          items={todayRows.items} onOpen={sessionActions.openMenu} onRetry={loadToday} {...fold('today-training')} />
        <ReviewCard state={reviewState} error={reviewError} items={reviewAll} todayKey={todayKey}
          onReply={handleReply} onMarkSeen={handleMarkSeen} onReviewCheckin={handleCheckinReview}
          onRetry={() => { loadRecent(); loadWellness(); }} {...fold('today-review')} />
        <DiscomfortCard {...block('discomfort')} todayKey={todayKey} onRetry={loadRecent} {...fold('today-discomfort')} />
        <MissedCard {...block('missed')} todayKey={todayKey} clientsById={clientsById} onRetry={loadRecent} {...fold('today-missed')} />
        <AdherenceCard
          {...fold('today-adherence')}
          state={!derived ? 'loading' : derived.adherence.state === 'error' ? 'error' : (metrics ? 'ready' : 'loading')}
          error={derived?.adherence.error}
          metrics={metrics}
          onRetry={loadRecent}
        />
      </div>

      {sessionActions.layer}

      {inviteOpen && (
        <InviteClientDialog clients={recent.state === 'ready' && recent.clients.ok ? recent.clients.v : []} onClose={() => setInviteOpen(false)} />
      )}

      {assignTarget && (
        <WorkoutAssignmentModal
          clientId={assignTarget.clientId}
          initialDate={assignTarget.date}
          onClose={() => setAssignTarget(null)}
          onSave={() => { setAssignTarget(null); reloadAll(); }}
        />
      )}
    </section>
  );
}
