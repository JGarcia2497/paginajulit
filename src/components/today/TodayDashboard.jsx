import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { storage } from '../../services/storage';
import { useAuth } from '../../contexts/AuthProvider';
import { toast } from '../../utils/toast';
import { toDateKey } from '../../utils/dateUtils';
import { coachFeedbackOf, hasDiscomfort, isReviewed } from '../../utils/workoutResult';
import TeamCalendar from '../calendar/TeamCalendar';
import { useSessionActions } from '../calendar/useSessionActions';
import { TodayCard, TodayCardWindow } from './TodayCards';
import { AdherenceRow, DiscomfortRow, MissedRow, ReviewRow, TrainingRow } from './TodayRows';
import { lowWellbeingIds } from '../../utils/wellness';
import InviteClientDialog from './InviteClientDialog';
import { addDaysKey, clientFullName, resultDayKey, formatLongDay } from './todayUtils';
import { assignmentToEvent, isActiveClient } from './planning';
import { isTrackedClient } from '../../utils/clientState';
import WorkoutAssignmentModal from '../WorkoutAssignmentModal';
import { useNavigate } from 'react-router-dom';
import { CalendarPlus, CalendarX, ChartColumn, Dumbbell, MessageSquare, Plus, TriangleAlert, UserPlus } from 'lucide-react';
import PageHeader from '../ui/PageHeader';
import './Today.css';
import { useHolidays } from '../../hooks/useHolidays';
import { groupTeamEvents } from '../../utils/teamEvents';
import { loadGroupCatalog } from '../../utils/clientGroups';
import { subscribeTeams } from '../../services/teamSync';

const capitalize = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/* Pantalla "Hoy" (/coach/today), la de entrada del entrenador.
   Arriba, el calendario de todos sus deportistas; debajo, un mosaico de
   tarjetas de alto fijo con lo que pide atención (por revisar, hoy entrenan,
   molestias, perdidas, adherencia), cada una con su ventana ampliada.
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
  const loadRecent = useCallback(async ({ silent = false } = {}) => {
    // silent: tras un cambio se recarga sin vaciar las tarjetas.
    if (!silent) setRecent({ state: 'loading' });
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

  // ── Check-ins ──
  const [checkinReview, setCheckinReview] = useState({ state: 'loading', error: '', items: [] });
  const [checkinHandled, setCheckinHandled] = useState(() => new Set());
  const loadCheckins = useCallback(async () => {
    try {
      const cls = await (clientsPromise.current || loadClients());
      const all = await storage.getCheckinsForClients(cls);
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
  useEffect(() => { loadCheckins(); }, [loadCheckins]);

  useEffect(() => {
    loadClients();
    loadRecent();
  }, [loadClients, loadRecent]);

  // Sesiones borradas en esta visita: salen de las tarjetas y del calendario
  // al momento, sin esperar a la recarga.
  const [deletedIds, setDeletedIds] = useState(() => new Set());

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
    const assignments = asgOk ? asg.value.filter(a => mine(a.clientId) && !deletedIds.has(String(a.id))) : [];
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

    // Sesiones con "Bienestar bajo", comparando cada una con las anteriores de su cliente.
    const byClient = new Map();
    results.forEach(r => { const k = String(r.clientId); byClient.set(k, [...(byClient.get(k) || []), r]); });
    const low = new Set([...byClient.values()].flatMap(list => [...lowWellbeingIds(list)]));

    const toReview = results
      .filter(r => r.status === 'submitted' && !coachFeedbackOf(r) && !isReviewed(r))
      .map(r => ({ ...resultItem(r), low: low.has(r.id) })).sort(byDateDesc);

    const discomforts = results
      .filter(r => r.status === 'submitted' && hasDiscomfort(r))
      .map(resultItem)
      .filter(i => i.dayKey && i.dayKey >= weekAgo)
      .sort(byDateDesc);

    const missed = assignments
      .filter(a => a.scheduledAt && a.scheduledAt >= weekAgo && a.scheduledAt < todayKey)
      .filter(a => a.status === 'missed' || a.status === 'pending' || a.status === 'in_progress')
      .map(a => ({ ...assignmentToEvent(a, nameOf(a.clientId), todayKey), dayKey: a.scheduledAt }))
      .sort(byDateDesc);

    return {
      review: { state: errResults ? 'error' : 'ready', error: errResults, items: toReview },
      discomfort: { state: errResults ? 'error' : 'ready', error: errResults, items: discomforts },
      missed: { state: errAssignments ? 'error' : 'ready', error: errAssignments, items: missed },
      adherence: { state: errAssignments ? 'error' : 'ready', error: errAssignments, assignments, results, nameOf },
    };
  }, [recent, todayKey, deletedIds]);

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

  // Sesiones por revisar con un posible récord de fuerza (se aceptan en la ficha).
  const [recordIds, setRecordIds] = useState(() => new Set());
  useEffect(() => {
    if (!derived || derived.review.state !== 'ready') return undefined;
    let cancelled = false;
    storage.getRecordResultIds(derived.review.items.map(i => i.result))
      .then(ids => { if (!cancelled) setRecordIds(ids); })
      .catch(err => console.error('Posibles récords', err));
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
      return true;
    } catch (err) {
      toast.error('No se pudo enviar el feedback: ' + err.message);
      return false;
    }
  };

  const checkinItems = checkinReview.items.filter(i => !checkinHandled.has(i.checkin.id));
  const handleCheckinReview = async (item, text) => {
    try {
      await storage.reviewCheckin(item.checkin.id, text, reviewerName);
      setCheckinHandled(prev => new Set(prev).add(item.checkin.id));
      toast.success(text ? `Respuesta enviada a ${item.clientName}` : 'Check-in marcado como visto');
      return true;
    } catch (err) {
      toast.error('No se pudo guardar: ' + err.message);
      return false;
    }
  };

  // "Por revisar" junta sesiones y check-ins; las sesiones con bienestar bajo van primero.
  const reviewAll = useMemo(() => {
    const ci = checkinItems.map(i => ({ ...i, kind: 'checkin' }));
    const se = reviewItems.map(i => ({ ...i, kind: 'session', record: recordIds.has(String(i.result.id)) }));
    return [...ci, ...se].sort((a, b) => (b.low ? 1 : 0) - (a.low ? 1 : 0) || (b.dayKey || '').localeCompare(a.dayKey || ''));
  }, [checkinItems, reviewItems, recordIds]);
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

  // ── Menú de cada sesión: abrir, reprogramar, cancelar ──
  const reloadAll = useCallback((info) => {
    if (info?.deletedId) setDeletedIds(prev => new Set(prev).add(info.deletedId));
    loadRecent({ silent: true });
    loadToday();
  }, [loadRecent, loadToday]);
  // Un cambio hecho desde las tarjetas también recarga el calendario.
  const [calendarReload, setCalendarReload] = useState(0);
  const changedFromCards = useCallback((info) => { reloadAll(info); setCalendarReload(n => n + 1); }, [reloadAll]);
  const { holidayOf } = useHolidays();
  const sessionActions = useSessionActions({ onChanged: changedFromCards, holidayOf });
  useEffect(() => subscribeTeams(() => { loadRecent({ silent: true }); loadToday(); }), [loadRecent, loadToday]);
  const [groupNames, setGroupNames] = useState(() => new Map());
  useEffect(() => {
    let alive = true;
    loadGroupCatalog().then(c => { if (alive) setGroupNames(new Map([...c.groups, ...c.subgroups].map(g => [String(g.id), g.name]))); }).catch(console.error);
    return () => { alive = false; };
  }, []);
  const trainingToday = todayRows.items.filter(i => !deletedIds.has(String(i.assignmentId)));
  // Los equipos, una fila cada uno; el número de la tarjeta cuenta personas.
  const trainingGroups = groupTeamEvents(trainingToday, id => groupNames.get(String(id)));
  const trainingItems = [...trainingGroups.teams, ...trainingGroups.loose];

  const clientsById = useMemo(() => new Map((recent.state === 'ready' && recent.clients.ok ? recent.clients.v : []).map(c => [String(c.id), c])), [recent]);

  // ── Tarjetas ── (la misma definición pinta la tarjeta y su ventana)
  const block = (key) => (derived ? derived[key] : { state: 'loading', items: [] });
  const resultKey = (i) => i.result.id;
  const adherenceTotal = metrics?.aggregate?.adherencePercentage;
  const adherenceItems = metrics?.clients || [];
  const cards = [
    {
      id: 'review', title: 'Por revisar', icon: MessageSquare, subtitle: '30 días',
      help: 'Sesiones completadas y check-ins semanales de los últimos 30 días sin feedback ni marca de vista. Las sesiones con bienestar bajo van primero.',
      state: reviewState, error: reviewError, items: reviewAll, count: reviewAll.length, empty: 'Todo revisado.',
      onRetry: () => { loadRecent(); loadCheckins(); },
      keyOf: (i) => (i.kind === 'checkin' ? `c-${i.checkin.id}` : `s-${i.result.id}`),
      row: (i) => (
        <ReviewRow item={i} todayKey={todayKey}
          onSeen={i.kind === 'checkin' ? (it) => handleCheckinReview(it, '') : handleMarkSeen}
          onReply={i.kind === 'checkin' ? handleCheckinReview : handleReply} />
      ),
    },
    {
      id: 'training', title: 'Hoy entrenan', icon: Dumbbell,
      help: 'Clientes con sesión hoy (las canceladas no cuentan). Pulsa una para abrirla, reprogramarla, cancelarla o borrarla.',
      state: todayRows.state, error: todayRows.error, items: trainingItems,
      count: trainingToday.filter(i => i.state !== 'cancelled').length, empty: 'Nadie tiene sesión hoy.',
      onRetry: loadToday, keyOf: (i) => i.id,
      row: (i) => <TrainingRow item={i} onOpen={sessionActions.openMenu} />,
    },
    {
      id: 'discomfort', title: 'Molestias', icon: TriangleAlert, subtitle: '7 días',
      help: 'Molestias marcadas por los clientes en los últimos 7 días.',
      ...block('discomfort'), count: block('discomfort').items.length, empty: 'Nadie ha marcado molestias.',
      onRetry: () => loadRecent(), keyOf: resultKey,
      row: (i) => <DiscomfortRow item={i} todayKey={todayKey} />,
    },
    {
      id: 'missed', title: 'Perdidas', icon: CalendarX, subtitle: '7 días',
      help: 'Sesiones sin hacer de los últimos 7 días (las canceladas no cuentan).',
      ...block('missed'), count: block('missed').items.length, empty: 'Ninguna sesión perdida.',
      onRetry: () => loadRecent(), keyOf: (i) => i.id,
      row: (i) => <MissedRow item={i} todayKey={todayKey} client={clientsById.get(String(i.clientId))} onOpen={sessionActions.openMenu} />,
    },
    {
      id: 'adherence', title: 'Adherencia', icon: ChartColumn,
      subtitle: adherenceTotal !== null && adherenceTotal !== undefined ? `30 días · ${Math.round(adherenceTotal)}% de media` : '30 días',
      help: 'Sesiones completadas sobre programadas en los últimos 30 días (sin contar las canceladas).',
      state: !derived ? 'loading' : derived.adherence.state === 'error' ? 'error' : (metrics ? 'ready' : 'loading'),
      error: derived?.adherence.error, items: adherenceItems, count: adherenceItems.length, empty: 'Sin sesiones en los últimos 30 días.',
      onRetry: () => loadRecent(), keyOf: (i) => i.clientId,
      row: (i) => <AdherenceRow item={i} />,
    },
  ];
  const [expandedId, setExpandedId] = useState(null);
  const closeExpanded = useCallback(() => setExpandedId(null), []);
  const expanded = cards.find(c => c.id === expandedId);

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

      <TeamCalendar
        storageKey="julit.hoy.calendario"
        defaults={{ view: 'planner', range: '7d' }}
        getClients={() => clientsPromise.current || loadClients()}
        onChanged={reloadAll}
        reloadToken={calendarReload}
        deletedIds={deletedIds}
      />

      <div className="today__cards" role="group" aria-label="Pendiente de atención">
        {cards.map(card => <TodayCard key={card.id} card={card} onExpand={() => setExpandedId(card.id)} />)}
      </div>

      {/* Antes de `layer`: el menú y las ventanas de sesión se abren encima */}
      {expanded && <TodayCardWindow key={expanded.id} card={expanded} blocked={sessionActions.busy} onClose={closeExpanded} />}

      {sessionActions.layer}

      {inviteOpen && (
        <InviteClientDialog clients={recent.state === 'ready' && recent.clients.ok ? recent.clients.v : []} onClose={() => setInviteOpen(false)} />
      )}

      {assignTarget && (
        <WorkoutAssignmentModal
          clientId={assignTarget.clientId}
          initialDate={assignTarget.date}
          onClose={() => setAssignTarget(null)}
          onSave={() => { setAssignTarget(null); changedFromCards(); }}
        />
      )}
    </section>
  );
}
