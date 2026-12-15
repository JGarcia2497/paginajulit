import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { storage } from '../../services/storage';
import { useAuth } from '../../contexts/AuthProvider';
import { toast } from '../../utils/toast';
import { toDateKey } from '../../utils/dateUtils';
import { coachFeedbackOf, hasDiscomfort, isReviewed } from '../../utils/workoutResult';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import SessionCalendar from '../calendar/SessionCalendar';
import { useSessionActions } from '../calendar/useSessionActions';
import { CheckinReviewCard, ReviewCard, DiscomfortCard, MissedCard, AdherenceCard, TrainingTodayCard, NoUpcomingCard, TodayCounters, WellnessCard, LoadCard, TestsCard } from './TodayCards';
import { lowWellness } from '../../utils/wellness';
import { loadRatio, LOAD_ALERT } from '../../utils/trainingLoad';
import { pendingTestsFor, testFrequency } from '../../utils/periodicTests';
import InviteClientDialog from './InviteClientDialog';
import { useStoredState } from '../../hooks/useStoredState';
import { visibleDays, addDaysKey, clientFullName, resultDayKey, formatLongDay, formatShortDay } from './todayUtils';
import { buildPlanning } from './planning';
import WeeksTracker from './WeeksTracker';
import './WeeksTracker.css';
import WorkoutAssignmentModal from '../WorkoutAssignmentModal';
import { loadGroupCatalog } from '../../utils/clientGroups';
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

  // ── Bienestar (check-ins) ──
  const [wellness, setWellness] = useState({ state: 'loading', error: '', items: [] });
  const [checkinReview, setCheckinReview] = useState({ state: 'loading', error: '', items: [] });
  const [checkinHandled, setCheckinHandled] = useState(() => new Set());
  const loadWellness = useCallback(async () => {
    try {
      const cls = await (clientsPromise.current || loadClients());
      const all = await storage.getCheckinsForClients(cls);
      const byClient = new Map();
      all.forEach(c => { const k = String(c.clientId); if (!byClient.has(k)) byClient.set(k, []); byClient.get(k).push(c); });
      const items = [];
      cls.forEach(cl => {
        const low = lowWellness(byClient.get(String(cl.id)) || []);
        if (low) items.push({ clientId: cl.id, clientName: clientFullName(cl), ...low });
      });
      items.sort((a, b) => b.drop - a.drop);
      setWellness({ state: 'ready', error: '', items });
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
      setWellness({ state: 'error', error: err.message || '', items: [] });
      setCheckinReview({ state: 'error', error: err.message || '', items: [] });
    }
  }, [loadClients, todayKey]);
  useEffect(() => { loadWellness(); }, [loadWellness]);

  // ── Carga de entrenamiento ──
  const [loadAlert, setLoadAlert] = useState({ state: 'loading', error: '', items: [] });
  const loadLoad = useCallback(async () => {
    try {
      const [cls, results] = await Promise.all([clientsPromise.current || loadClients(), storage.getRecentResults(42)]);
      const byClient = new Map();
      results.forEach(r => { const k = String(r.clientId); if (!byClient.has(k)) byClient.set(k, []); byClient.get(k).push(r); });
      const items = [];
      cls.forEach(cl => {
        const r = loadRatio(byClient.get(String(cl.id)) || [], todayKey);
        if (r && r.ratio > LOAD_ALERT) items.push({ clientId: cl.id, clientName: clientFullName(cl), ...r });
      });
      items.sort((a, b) => b.ratio - a.ratio);
      setLoadAlert({ state: 'ready', error: '', items });
    } catch (err) {
      console.error(err);
      setLoadAlert({ state: 'error', error: err.message || '', items: [] });
    }
  }, [loadClients, todayKey]);
  useEffect(() => { loadLoad(); }, [loadLoad]);

  // ── Tests periódicos pendientes ──
  const [testsPending, setTestsPending] = useState({ state: 'loading', error: '', items: [] });
  const loadTests = useCallback(async () => {
    try {
      const [cls, defs] = await Promise.all([clientsPromise.current || loadClients(), storage.getTestDefinitions()]);
      const periodic = defs.filter(d => testFrequency(d));
      if (periodic.length === 0) { setTestsPending({ state: 'ready', error: '', items: [] }); return; }
      const lists = await Promise.all(cls.map(c => storage.getTestResults(c.id).catch(err => { console.error('Tests', err); return []; })));
      const items = [];
      cls.forEach((cl, i) => {
        const tests = pendingTestsFor(periodic, lists[i], todayKey);
        if (tests.length) items.push({ clientId: cl.id, clientName: clientFullName(cl), tests });
      });
      items.sort((a, b) => a.clientName.localeCompare(b.clientName, 'es'));
      setTestsPending({ state: 'ready', error: '', items });
    } catch (err) {
      console.error(err);
      setTestsPending({ state: 'error', error: err.message || '', items: [] });
    }
  }, [loadClients, todayKey]);
  useEffect(() => { loadTests(); }, [loadTests]);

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

  const handleMarkSeen = async (item) => {
    try {
      await storage.markWorkoutResultReviewed(item.result.id, reviewerName);
      markHandled(item.result.id);
      toast.success('Sesión marcada como vista');
    } catch (err) {
      toast.error('No se pudo marcar como vista: ' + err.message);
    }
  };

  // ── Planificación de las próximas semanas (seguimiento) ──
  // Asignaciones desde el lunes de esta semana hasta 4 semanas después,
  // programas asignados y grupos (para el filtro).
  const [plan, setPlan] = useState({ state: 'loading', error: '', data: null });
  const planRequest = useRef(0);
  const loadPlan = useCallback(async () => {
    const req = ++planRequest.current;
    setPlan(prev => ({ ...prev, state: 'loading', error: '' }));
    try {
      const from = toDateKey(new Date());
      const [cls, assignments, programAssignments, programs, groupCatalog] = await Promise.all([
        clientsPromise.current || loadClients(),
        storage.getWorkoutAssignmentsInRange(from, addDaysKey(from, 27)),
        storage.getProgramAssignments(),
        storage.getPrograms(),
        loadGroupCatalog().catch(() => ({ groups: [], subgroups: [] })),
      ]);
      if (req !== planRequest.current) return;
      setPlan({ state: 'ready', error: '', data: { clients: cls, assignments, programAssignments, programs, ...groupCatalog } });
    } catch (err) {
      console.error(err);
      if (req === planRequest.current) setPlan(prev => ({ ...prev, state: 'error', error: err.message || '' }));
    }
  }, [loadClients]);

  useEffect(() => { loadPlan(); }, [loadPlan]);

  const planning = useMemo(() => {
    if (!plan.data) return null;
    const ids = new Set(plan.data.clients.map(c => String(c.id)));
    return buildPlanning({
      clients: plan.data.clients,
      assignments: plan.data.assignments.filter(a => ids.has(String(a.clientId))),
      programAssignments: plan.data.programAssignments,
      programs: plan.data.programs,
      todayKey,
    });
  }, [plan.data, todayKey]);

  // Asignar una sesión (desde el seguimiento o la cabecera).
  const [assignTarget, setAssignTarget] = useState(null); // { clientId, date }
  const [inviteOpen, setInviteOpen] = useState(false);

  // "Hoy entrenan" y "Sin sesiones por delante", a partir del seguimiento.
  const upcoming = useMemo(() => {
    if (!planning) return null;
    const until = addDaysKey(todayKey, 6);
    const today = [];
    const noUpcoming = [];
    for (const r of planning.rows) {
      (r.byDay.get(todayKey) || []).forEach(s => today.push(s));
      let next = 0;
      for (const [d, list] of r.byDay) {
        if (d >= todayKey && d <= until) next += list.filter(s => s.state !== 'cancelled').length;
      }
      const ending = r.program && r.program.end >= todayKey && r.program.end <= until;
      if (next === 0 || ending) {
        const reasons = [];
        if (next === 0) reasons.push('Nada asignado en 7 días');
        if (ending) reasons.push(`${r.program.name} termina el ${formatShortDay(r.program.end)}`);
        noUpcoming.push({ clientId: r.client.id, clientName: r.name, reason: reasons.join(' · ') });
      }
    }
    today.sort((a, b) => (a.state === 'cancelled') - (b.state === 'cancelled') || a.clientName.localeCompare(b.clientName, 'es'));
    return { today, noUpcoming };
  }, [planning, todayKey]);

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
    });
  };

  // ── Menú de cada sesión: abrir, reprogramar, cancelar ──
  const reloadAll = useCallback(() => { loadCalendar(); loadRecent(); loadPlan(); }, [loadCalendar, loadRecent, loadPlan]);
  const { holidayOf } = useHolidays();
  const sessionActions = useSessionActions({ onChanged: reloadAll, holidayOf });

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
            <button type="button" className="ph__btn ph__btn--ghost" onClick={() => setInviteOpen(true)}>
              <UserPlus size={16} strokeWidth={2} aria-hidden="true" />
              Invitar cliente
            </button>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={() => navigate('/coach/workouts/sessions?nueva=1')}>
              <Plus size={16} strokeWidth={2.25} aria-hidden="true" />
              Crear sesión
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
          { id: 'hoy', label: 'Hoy entrenan', target: 'today-training', value: upcoming ? upcoming.today.filter(s => s.state !== 'cancelled').length : null },
          { id: 'rev', label: 'Por revisar', target: 'today-review', value: derived && derived.review.state === 'ready' ? reviewItems.length : null },
          { id: 'mol', label: 'Molestias 7 días', target: 'today-discomfort', value: derived && derived.discomfort.state === 'ready' ? derived.discomfort.items.length : null },
          { id: 'chk', label: 'Check-ins por revisar', target: 'today-checkins', value: checkinReview.state === 'ready' ? checkinItems.length : null },
          { id: 'tst', label: 'Tests pendientes', target: 'today-tests', value: testsPending.state === 'ready' ? testsPending.items.length : null },
          { id: 'car', label: 'Carga alta', target: 'today-load', value: loadAlert.state === 'ready' ? loadAlert.items.length : null },
          { id: 'bie', label: 'Bienestar bajo', target: 'today-wellness', value: wellness.state === 'ready' ? wellness.items.length : null },
          { id: 'per', label: 'Perdidas 7 días', target: 'today-missed', value: derived && derived.missed.state === 'ready' ? derived.missed.items.length : null },
        ]}
      />

      <div className="today__layout">
        <div className="today__main">
          <SessionCalendar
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
            onEventClick={sessionActions.openMenu}
            holidayOf={holidayOf}
            onRetry={loadCalendar}
          />
        </div>

        <aside className="today__side" aria-label="Pendiente de atención">
          <TrainingTodayCard state={plan.state === 'error' ? 'error' : upcoming ? 'ready' : 'loading'} error={plan.error}
            items={upcoming?.today || []} onOpen={sessionActions.openMenu} onRetry={loadPlan} {...fold('today-training')} />
          <ReviewCard {...block('review')} items={reviewItems} todayKey={todayKey}
            onReply={handleReply} onMarkSeen={handleMarkSeen} onRetry={loadRecent} {...fold('today-review')} />
          <CheckinReviewCard {...checkinReview} items={checkinItems} todayKey={todayKey} onReview={handleCheckinReview} onRetry={loadWellness} {...fold('today-checkins')} />
          <DiscomfortCard {...block('discomfort')} todayKey={todayKey} onRetry={loadRecent} {...fold('today-discomfort')} />
          <WellnessCard {...wellness} todayKey={todayKey} onRetry={loadWellness} {...fold('today-wellness')} />
          <TestsCard {...testsPending} onRetry={loadTests} {...fold('today-tests')} />
          <LoadCard {...loadAlert} todayKey={todayKey} onRetry={loadLoad} {...fold('today-load')} />
          <MissedCard {...block('missed')} todayKey={todayKey} onRetry={loadRecent} {...fold('today-missed')} />
          <NoUpcomingCard state={plan.state === 'error' ? 'error' : upcoming ? 'ready' : 'loading'} error={plan.error}
            items={upcoming?.noUpcoming || []} onAssign={(clientId) => setAssignTarget({ clientId, date: todayKey })}
            onRetry={loadPlan} {...fold('today-upcoming')} />
          <AdherenceCard
            {...fold('today-adherence')}
            state={!derived ? 'loading' : derived.adherence.state === 'error' ? 'error' : (metrics ? 'ready' : 'loading')}
            error={derived?.adherence.error}
            metrics={metrics}
            onRetry={loadRecent}
          />
        </aside>
      </div>

      <WeeksTracker
        state={plan.state}
        error={plan.error}
        planning={planning}
        groups={plan.data?.groups}
        subgroups={plan.data?.subgroups}
        holidayOf={holidayOf}
        todayKey={todayKey}
        onOpenSession={sessionActions.openMenu}
        onAssign={(clientId, date) => setAssignTarget({ clientId, date })}
        onRetry={loadPlan}
      />

      {sessionActions.layer}

      {inviteOpen && (
        <InviteClientDialog clients={plan.data?.clients || []} onClose={() => setInviteOpen(false)} />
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
