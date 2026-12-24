import { useEffect, useMemo, useState, useCallback } from 'react';
import { storage } from '../../services/storage';
import { toDateKey, formatDayKey } from '../../utils/dateUtils';
import { sessionState } from '../../utils/sessionStatus';
import { formatShortDay, addDaysKey, parseKey } from '../today/todayUtils';
import { adherence30, nextSession, meanRpe, adherenceStreak, lastTests, weeklyE1rm } from '../../utils/clientSummary';
import { exercisesWithData, buildSessions } from '../../utils/loadAnalytics';
import { oneRmOf } from '../../utils/marks';
import { testSeries } from '../../utils/periodicTests';
import { latestAssessment, savedAssessments, parseQuantValue } from '../../utils/assessments';
import { WELLNESS_ITEMS, wellnessSeries, fmtScore } from '../../utils/wellness';
import { weeklyLoad, loadRatio } from '../../utils/trainingLoad';
import { discomfortSummary, hasDiscomfort } from '../../utils/workoutResult';
import { useStoredState } from '../../hooks/useStoredState';
import ClampText from '../ui/ClampText';
import FilterSelect from '../ui/FilterSelect';
import SegmentedControl from '../ui/SegmentedControl';
import Chart from '../ui/Chart';
import LineChart from '../charts/LineChart';
import ClientMarks from '../ClientMarks';
import ClientLoads from '../ClientLoads';
import GoalRow from '../goals/GoalRow';
import GoalFormModal from '../goals/GoalFormModal';
import GoalsListModal from '../goals/GoalsListModal';
import { activeGoalsSorted } from '../../utils/goals';
import { toast } from '../../utils/toast';
import { buildTimeline, latestPerType } from '../../utils/timeline';
import { TimelineList, TimelineModal } from './Timeline';
import { useAuth } from '../../contexts/AuthProvider';
import ProgramPreviewModal from '../ProgramPreviewModal';
import AssessmentPdfViewer from '../assessment/AssessmentPdfViewer';
import AssignmentDetailModal from '../AssignmentDetailModal';
import { RatioMeter } from '../ClientTracking';
import '../ClientTracking.css';
import './tracking.css';

/* Pestaña Seguimiento de la ficha (9e · parte 4): tarjetas bajas en dos
   columnas, del mismo alto por fila. Los datos se piden de una vez en
   paralelo; cada tarjeta sin datos se queda en una línea gris o se oculta
   (nunca "N/A"). */

const nf = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });
const fmt = (v) => nf.format(v);
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dayMonth = (key) => { const d = parseKey(key); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const shift = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return toDateKey(d); };
const ok = (p) => p.catch(err => { console.error(err); return null; });
const PALETTE = ['var(--accent)', 'var(--green)', 'var(--orange)', 'var(--red)', 'var(--gray-500)'];
const dayOf = (iso) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) ? toDateKey(d) : ''; };

function Card({ title, color = 'var(--accent)', aside, wide = false, id, children }) {
  return (
    <section id={id} className={`sg__card ${wide ? 'sg__card--wide' : ''}`} aria-label={title}>
      <header className="sg__head">
        <span className="sg__bar" style={{ background: color }} aria-hidden="true" />
        <h3 className="sg__title">{title}</h3>
        {aside}
      </header>
      {children}
    </section>
  );
}
const Empty = ({ children }) => <p className="sg__empty">{children}</p>;

export default function ClientSeguimiento({ client }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [testId, setTestId] = useState(null);
  const [picked, setPicked] = useStoredState(`julit.progresion.${client.id}`, null);
  const [weeks, setWeeks] = useStoredState('julit.progresion.semanas', 12);
  const [showLoads, setShowLoads] = useState(false);
  const [goalForm, setGoalForm] = useState(null); // null | { goal? }
  const [goalsList, setGoalsList] = useState(false);
  const [tlAll, setTlAll] = useState(false);
  const [tlOpen, setTlOpen] = useState(null); // { kind: 'program' | 'pdf' | 'session', ... }
  const { userProfile } = useAuth();
  const today = toDateKey(new Date());

  const load = useCallback(async () => {
    const res = await Promise.all([
      ok(storage.getCalendarEvents({ startDate: shift(-200), endDate: shift(60), clientId: client.id, includeCoachInfo: false })),
      ok(storage.getWorkoutResults(client.id)),
      ok(storage.getClientMarkData(client.id)),
      ok(storage.getTestResults(client.id)),
      ok(storage.getTestDefinitions()),
      ok(storage.getAssessments(client.id)),
      ok(storage.getClientCheckins(client.id)),
      ok(storage.getClientGoals(client.id)),
      ok(storage.getProgramAssignments(client.id)),
      ok(storage.getPrograms()),
    ]);
    if (res.every(r => r === null)) { setError(true); return; }
    const [events, results, markData, testResults, definitions, assessments, checkins, goals, programAssignments, programs] = res;
    setData({
      events: (events || []).filter(e => e.type === 'workout' || e.type === 'free_session')
        .map(e => ({ ...e, state: sessionState({ status: e.status, date: e.date, type: e.type }, today) })).filter(e => e.state),
      results: results || [], markData, testResults: testResults || [], definitions: definitions || [],
      assessments: assessments || [], checkins: checkins || [], goals: goals || [],
      programAssignments: programAssignments || [], programs: programs || [],
    });
  }, [client.id, today]);
  useEffect(() => { load(); }, [load]);

  const view = useMemo(() => {
    if (!data) return null;
    const { events, results, markData } = data;
    const last = latestAssessment(data.assessments);
    const discomforts = results.filter(hasDiscomfort)
      .map(r => ({ date: dayOf(r.performedAt || r.createdAt), text: discomfortSummary(r) }))
      .filter(d => d.date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    const exercises = exercisesWithData(results).sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name, 'es'));
    const wellness = wellnessSeries(data.checkins).slice(-8);
    const load12 = weeklyLoad(results, today, 12);
    const weight = [
      ...savedAssessments(data.assessments).map(a => ({ date: a.date, value: parseQuantValue(a.sections?.personal?.weight) })),
      ...data.checkins.map(c => ({ date: String(c.weekKey || '').slice(0, 10), value: Number(c.weight) > 0 ? Number(c.weight) : null })),
    ].filter(p => p.date && p.value > 0).sort((a, b) => a.date.localeCompare(b.date));
    return {
      goals: (last?.sections?.goals?.text || '').trim(),
      injuries: [['Actuales', last?.sections?.injuries?.current], ['Previas', last?.sections?.injuries?.previous]].filter(([, t]) => (t || '').trim()),
      discomforts,
      adh: adherence30(events, today), next: nextSession(events, today), rpe: meanRpe(events), streak: adherenceStreak(events, today),
      tests: lastTests(data.definitions, data.testResults, 12),
      exercises, wellness, load12, anyLoad: load12.some(w => w.load > 0), ratio: loadRatio(results, today),
      markMap: markData?.map || new Map(), weight,
      timeline: buildTimeline({ client, programAssignments: data.programAssignments, programs: data.programs, assessments: data.assessments, testResults: data.testResults, definitions: data.definitions, marks: markData?.marks || [], results, goals: data.goals, todayKey: today }),
      goalCtx: { testResults: data.testResults, definitions: data.definitions, markMap: markData?.map || new Map(), weightPoints: weight },
    };
  }, [data, today, client]);


  // Prog. de cargas: los elegidos (o los 4 con más sesiones) y sus series semanales
  const chosen = useMemo(() => {
    if (!view) return [];
    const ids = (picked && picked.length ? picked : view.exercises.slice(0, 4).map(e => e.exerciseId)).filter(id => view.exercises.some(e => e.exerciseId === id));
    return ids.slice(0, 4).map((id, i) => {
      const ex = view.exercises.find(e => e.exerciseId === id);
      const sessions = buildSessions(data.results, id, { markOneRm: oneRmOf(view.markMap, id) });
      return { id, name: ex.name || 'Ejercicio', color: PALETTE[i], series: weeklyE1rm(sessions, today, weeks) };
    });
  }, [view, data, picked, weeks, today]);

  const upsertGoal = (saved) => setData(d => ({ ...d, goals: d.goals.some(g => g.id === saved.id) ? d.goals.map(g => (g.id === saved.id ? saved : g)) : [...d.goals, saved] }));
  const achieveGoal = async (goal) => {
    try {
      const saved = await storage.saveClientGoal({ ...goal, status: 'achieved', achievedAt: today });
      upsertGoal(saved);
      toast.success('Objetivo conseguido');
    } catch (err) {
      console.error(err);
      toast.error('No se pudo guardar: ' + (err.message || 'error'));
    }
  };

  const scrollTo = (id) => setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  // Al pulsar un hito se abre lo que corresponde.
  const openMilestone = (it) => {
    setTlAll(false);
    if (it.type === 'programa') { if (it.ref.program) setTlOpen({ kind: 'program', program: it.ref.program, assignment: it.ref.assignment }); else toast.info('Este programa ya no existe.'); }
    else if (it.type === 'valoracion') setTlOpen({ kind: 'pdf', assessment: it.ref.assessment });
    else if (it.type === 'test') { setTestId(it.ref.definitionId); scrollTo('sg-tests'); }
    else if (it.type === 'marca') scrollTo('sg-marks');
    else if (it.type === 'objetivo') setGoalForm({ goal: it.ref.goal });
    else if (it.type === 'molestia') {
      const r = it.ref.result;
      const aid = String(r.assignmentId || r.workoutAssignmentId || '');
      const ev = aid && data.events.find(e => String(e.assignmentId) === aid);
      if (ev) setTlOpen({ kind: 'session', event: ev });
      else toast.info('Esta molestia es de una sesión libre: no hay sesión que abrir.');
    }
  };

  if (error) return <p className="sg__empty" role="alert">No se pudo cargar el seguimiento.</p>;
  if (!data || !view) return <div className="sg__skeleton" role="status" aria-label="Cargando el seguimiento"><span /><span /><span /><span /></div>;

  const figures = [
    view.adh && { key: 'adh', label: 'Adherencia 30 días', value: `${view.adh.pct} %`, aux: `${view.adh.done} de ${view.adh.total}`, color: view.adh.pct >= 80 ? 'var(--green)' : 'var(--orange)' },
    view.next && { key: 'next', label: 'Próxima sesión', value: formatShortDay(view.next.date), aux: view.next.title, color: 'var(--accent-ink)' },
    { key: 'streak', label: 'Racha ≥ 80 %', value: `${view.streak} ${view.streak === 1 ? 'semana' : 'semanas'}`, aux: 'seguidas', color: 'var(--green)' },
    view.rpe && { key: 'rpe', label: 'RPE medio', value: fmt(view.rpe.value), aux: `últimas ${view.rpe.count} sesiones`, color: 'var(--gray-400)' },
  ].filter(Boolean);

  const currentTest = view.tests.find(t => t.id === testId) || view.tests[0];
  const testPoints = currentTest ? testSeries(data.definitions.find(d => d.id === currentTest.id), data.testResults).points : [];
  const exOptions = view.exercises.filter(e => !chosen.some(c => c.id === e.exerciseId)).map(e => ({ value: e.exerciseId, label: e.name || 'Ejercicio' }));
  const setChosen = (ids) => setPicked(ids);
  const hasInjuryData = view.injuries.length > 0 || view.discomforts.length > 0;
  const w = view.weight;
  const shownGoals = activeGoalsSorted(data.goals).slice(0, 3);

  return (
    <div className="sg">
      <div className="sg__grid">
        <Card title="Objetivos" color="var(--green)" aside={
          <button type="button" className="gl__add" onClick={() => setGoalForm({})}>Añadir objetivo</button>
        }>
          {view.goals && <ClampText text={view.goals} lines={3} />}
          {data.goals.length > 0 && (
            <>
              {shownGoals.length > 0 && (
                <ul className="gl__list">
                  {shownGoals.map(g => <GoalRow key={g.id} goal={g} ctx={view.goalCtx} onEdit={(x) => setGoalForm({ goal: x })} onAchieve={achieveGoal} />)}
                </ul>
              )}
              {(data.goals.length > shownGoals.length) && (
                <button type="button" className="gl__link" onClick={() => setGoalsList(true)}>Ver todos</button>
              )}
            </>
          )}
        </Card>
        {hasInjuryData && (
          <Card title="Lesiones y molestias" color="var(--orange)">
            {view.injuries.map(([l, t]) => (
              <div key={l} className="sg__field"><span className="sg__label">{l}</span><ClampText text={t.trim()} lines={2} /></div>
            ))}
            {view.discomforts.length > 0 && (
              <div className="sg__field">
                <span className="sg__label">Marcadas por el deportista</span>
                <ul className="sg__list">{view.discomforts.map((d, i) => <li key={i}><span className="sg__muted">{dayMonth(d.date)}</span> {d.text}</li>)}</ul>
              </div>
            )}
          </Card>
        )}
      </div>

      <div className="sg__figs">
        {figures.map(f => (
          <div key={f.key} className="sg__fig">
            <span className="sg__fig-bar" style={{ background: f.color }} aria-hidden="true" />
            <span className="sg__fig-label">{f.label}</span>
            <span className="sg__fig-value">{f.value}</span>
            <span className="sg__fig-aux">{f.aux}</span>
          </div>
        ))}
      </div>

      <div className="sg__grid">
        <Card title="Bienestar" color="var(--green)" aside={view.wellness.length > 0 && <span className="sg__muted">Último: {fmtScore(view.wellness[view.wellness.length - 1].score)} / 5</span>}>
          {view.wellness.length === 0 ? <Empty>Se completará con el primer check-in.</Empty> : (
            <>
              <Chart height={170} labels={view.wellness.map(s => dayMonth(s.weekKey))} leftDomain={[1, 5]} formatLeft={(v) => String(Math.round(v))}
                lines={WELLNESS_ITEMS.map((it, i) => ({ id: it.key, label: it.label, color: PALETTE[i], dots: true, values: view.wellness.map(s => s.wellness?.[it.key] ?? null) }))}
                tooltipTitle={(i) => `Semana del ${dayMonth(addDaysKey(view.wellness[i].weekKey, -6))}`} ariaLabel="Las cinco escalas de bienestar de las últimas semanas, de 1 a 5" />
            </>
          )}
        </Card>
        <Card title="Carga de entrenamiento" aside={<span className="sg__muted">RPE × minutos</span>}>
          {!view.anyLoad ? <Empty>Se completará con las primeras sesiones con duración.</Empty> : (
            <>
              <Chart height={150} labels={view.load12.map(x => dayMonth(x.weekKey))} labelEvery={2} formatLeft={(v) => String(Math.round(v))}
                bars={[{ id: 'load', label: 'Carga', color: 'var(--accent-ink)', values: view.load12.map(x => x.load) }]}
                tooltipTitle={(i) => `Semana del ${dayMonth(view.load12[i].weekKey)}`} tooltipExtra={(i) => [`${view.load12[i].sessions} ${view.load12[i].sessions === 1 ? 'sesión' : 'sesiones'}`]}
                ariaLabel="Carga semanal de las últimas 12 semanas" />
              <RatioMeter ratio={view.ratio} />
            </>
          )}
        </Card>
      </div>

      {view.tests.length > 0 && (
        <Card title="Valoración cuantitativa" wide id="sg-tests">
          <div className="sg__two">
            <table className="sg__table">
              <thead><tr><th scope="col">Test</th><th scope="col">Actual</th><th scope="col">Anterior</th><th scope="col">Cambio</th></tr></thead>
              <tbody>
                {view.tests.map(t => (
                  <tr key={t.id} className={t.id === currentTest.id ? 'is-on' : ''}>
                    <th scope="row"><button type="button" className="sg__rowbtn" onClick={() => setTestId(t.id)} aria-pressed={t.id === currentTest.id}>{t.name}</button></th>
                    <td>{fmt(t.current)}{t.unit ? ` ${t.unit}` : ''}</td>
                    <td className="sg__muted">{t.previous !== null ? fmt(t.previous) : '—'}</td>
                    <td className={t.better === 'mejora' ? 'sg__up' : t.better === 'empeora' ? 'sg__down' : 'sg__muted'}>{t.change === null ? '—' : `${t.change > 0 ? '+' : ''}${fmt(t.change)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="sg__mini">
              <span className="sg__label">Evolución · {currentTest.name}</span>
              {testPoints.length > 0 && <LineChart points={testPoints} unit={currentTest.unit} formatValue={fmt} formatDate={formatDayKey} height={120} ariaLabel={`Evolución de ${currentTest.name}`} />}
            </div>
          </div>
        </Card>
      )}

      <Card title="Marcas (1RM)" wide id="sg-marks"><ClientMarks clientId={client.id} /></Card>

      {view.exercises.length > 0 && (
        <Card title="Progresión de cargas" wide aside={
          <SegmentedControl ariaLabel="Periodo" size="sm" options={[{ value: 8, label: '8 sem.' }, { value: 12, label: '12 sem.' }, { value: 26, label: '26 sem.' }]} value={weeks} onChange={setWeeks} />
        }>
          <div className="sg__chips">
            {chosen.map(c => (
              <span key={c.id} className="sg__chip"><span className="sg__swatch" style={{ background: c.color }} aria-hidden="true" />{c.name}
                <button type="button" className="sg__chip-x" aria-label={`Quitar ${c.name}`} onClick={() => setChosen(chosen.filter(x => x.id !== c.id).map(x => x.id))}>×</button></span>
            ))}
            {chosen.length < 4 && exOptions.length > 0 && (
              <FilterSelect size="sm" className="sg__add" ariaLabel="Añadir ejercicio" placeholder="Añadir ejercicio" searchPlaceholder="Buscar ejercicio…" clearable={false} value={null}
                options={exOptions} onChange={v => v && setChosen([...chosen.map(x => x.id), v])} />
            )}
          </div>
          {chosen.length === 0 ? <Empty>Elige al menos un ejercicio.</Empty> : (
            <>
              <Chart height={200} labels={chosen[0].series.map(s => dayMonth(s.weekKey))} formatLeft={(v) => String(Math.round(v))}
                lines={chosen.map(c => ({ id: c.id, label: c.name, color: c.color, dots: true, values: c.series.map(s => s.value) }))}
                formatValue={(s, v) => `${fmt(v)} kg`} tooltipTitle={(i) => `Semana del ${dayMonth(chosen[0].series[i].weekKey)}`}
                emptyText="Sin series con peso en este periodo." ariaLabel="1RM estimado semanal de los ejercicios elegidos" />
            </>
          )}
          <button type="button" className="sg__link" onClick={() => setShowLoads(s => !s)} aria-expanded={showLoads}>{showLoads ? 'Ocultar analítica detallada' : 'Ver analítica detallada'}</button>
        </Card>
      )}

      {showLoads && <div className="sg__loads"><ClientLoads clientId={client.id} /></div>}

      {view.timeline.length > 0 && (
        <Card title="Línea de tiempo" wide color="var(--gray-400)" aside={view.timeline.length > 8 ? <button type="button" className="gl__link" onClick={() => setTlAll(true)}>Ver todo</button> : null}>
          <TimelineList items={latestPerType(view.timeline, 8).slice(0, 8)} onOpen={openMilestone} />
        </Card>
      )}

      {(w.length >= 1 || client.weight) && (
        <Card title="Peso corporal" wide color="var(--gray-400)">
          {w.length >= 2 ? (
            <LineChart points={w} unit="kg" formatValue={fmt} formatDate={formatDayKey} height={130} ariaLabel="Peso corporal registrado" />
          ) : (
            <p className="sg__big">{fmt(w.length ? w[0].value : Number(client.weight))} kg{w.length ? <span className="sg__muted"> · {formatDayKey(w[0].date)}</span> : null}</p>
          )}
        </Card>
      )}
      {tlAll && <TimelineModal items={view.timeline} onClose={() => setTlAll(false)} onOpen={openMilestone} />}
      {tlOpen?.kind === 'program' && (
        <ProgramPreviewModal program={tlOpen.program} activeAssignments={tlOpen.assignment?.status === 'active' ? 1 : 0} onClose={() => setTlOpen(null)} />
      )}
      {tlOpen?.kind === 'pdf' && (
        <AssessmentPdfViewer assessment={tlOpen.assessment} client={client}
          coachName={client.coachId && (userProfile?.uid === client.coachId || userProfile?.id === client.coachId) ? (userProfile?.fullName || userProfile?.email || '') : ''}
          onClose={() => setTlOpen(null)} />
      )}
      {tlOpen?.kind === 'session' && <AssignmentDetailModal event={tlOpen.event} readOnly onClose={() => setTlOpen(null)} />}
      {goalForm && (
        <GoalFormModal client={client} goal={goalForm.goal} ctx={view.goalCtx} onClose={() => setGoalForm(null)}
          onSaved={(saved) => { upsertGoal(saved); setGoalForm(null); }} />
      )}
      {goalsList && (
        <GoalsListModal goals={data.goals} ctx={view.goalCtx} onClose={() => setGoalsList(false)}
          onEdit={(g) => { setGoalsList(false); setGoalForm({ goal: g, back: true }); }} onAchieve={achieveGoal}
          onAdd={() => { setGoalsList(false); setGoalForm({}); }} />
      )}
    </div>
  );
}
