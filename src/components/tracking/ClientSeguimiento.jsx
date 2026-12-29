import { useEffect, useMemo, useState, useCallback } from 'react';
import { storage } from '../../services/storage';
import { toDateKey } from '../../utils/dateUtils';
import { sessionState } from '../../utils/sessionStatus';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { parseKey } from '../today/todayUtils';
import { weeklyE1rm } from '../../utils/clientSummary';
import { exercisesWithData, buildSessions } from '../../utils/loadAnalytics';
import { oneRmOf } from '../../utils/marks';
import { latestAssessment, savedAssessments, parseQuantValue } from '../../utils/assessments';
import { wellbeingOf } from '../../utils/wellness';
import { discomfortSummary, hasDiscomfort } from '../../utils/workoutResult';
import { useStoredState } from '../../hooks/useStoredState';
import FilterSelect from '../ui/FilterSelect';
import SegmentedControl from '../ui/SegmentedControl';
import Chart from '../ui/Chart';
import SessionBars from '../charts/SessionBars';
import ClientMarks from '../ClientMarks';
import ClientLoads from '../ClientLoads';
import GoalFormModal from '../goals/GoalFormModal';
import GoalsListModal from '../goals/GoalsListModal';
import { activeGoalsSorted, goalMeasurable } from '../../utils/goals';
import { toast } from '../../utils/toast';
import { buildTimeline, latestPerType } from '../../utils/timeline';
import { TimelineList, TimelineModal } from './Timeline';
import { GoalMini, InfoCard, InfoWindow } from './InfoCards';
import { useAuth } from '../../contexts/AuthProvider';
import ProgramPreviewModal from '../ProgramPreviewModal';
import AssessmentPdfViewer from '../assessment/AssessmentPdfViewer';
import AssignmentDetailModal from '../AssignmentDetailModal';
import './tracking.css';

/* Pestaña Seguimiento de la ficha (fase 14): una fila de cuatro tarjetas de
   102 px (Objetivos, Lesiones y molestias, Bienestar, Dureza), Seguimiento,
   Progresión de cargas y Línea de tiempo (recogida). Los datos se piden de una vez en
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
const wellnessColor = (v) => (v >= 4 ? 'var(--green)' : v === 3 ? 'var(--yellow)' : 'var(--red)');
const rpeColor = (v) => (v >= 9 ? 'var(--orange)' : 'var(--accent)');
const Empty = ({ children }) => <p className="sg__empty">{children}</p>;

export default function ClientSeguimiento({ client }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [picked, setPicked] = useStoredState(`julit.progresion.${client.id}`, null);
  const [weeks, setWeeks] = useStoredState('julit.progresion.semanas', 12);
  const [showLoads, setShowLoads] = useState(false);
  const [goalForm, setGoalForm] = useState(null); // null | { goal? }
  const [goalsList, setGoalsList] = useState(false);
  const [injuriesOpen, setInjuriesOpen] = useState(false);
  const [tlExpanded, setTlExpanded] = useState(false); // siempre recogida al entrar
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
    const { results, markData } = data;
    const last = latestAssessment(data.assessments);
    const discomforts = results.filter(hasDiscomfort)
      .map(r => ({ date: dayOf(r.performedAt || r.createdAt), text: discomfortSummary(r) }))
      .filter(d => d.date).sort((a, b) => b.date.localeCompare(a.date));
    const exercises = exercisesWithData(results).sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name, 'es'));
    // Las 10 últimas sesiones con ese dato, de la más antigua a la más reciente.
    const last10 = (valueOf) => results.filter(x => (!x.status || x.status === 'submitted') && valueOf(x) > 0)
      .map(x => ({ key: x.id, at: String(x.performedAt || x.createdAt || ''), date: dayOf(x.performedAt || x.createdAt), value: valueOf(x) }))
      .filter(x => x.date).sort((a, b) => a.at.localeCompare(b.at)).slice(-10);
    const wellness = last10(wellbeingOf);
    const rpe = last10(x => Number(x.feedbackRpe));
    const weight = [
      ...savedAssessments(data.assessments).map(a => ({ date: a.date, value: parseQuantValue(a.sections?.personal?.weight) })),
      ...data.checkins.map(c => ({ date: String(c.weekKey || '').slice(0, 10), value: Number(c.weight) > 0 ? Number(c.weight) : null })),
    ].filter(p => p.date && p.value > 0).sort((a, b) => a.date.localeCompare(b.date));
    return {
      goals: (last?.sections?.goals?.text || '').trim(),
      injuries: [['Actuales', last?.sections?.injuries?.current], ['Previas', last?.sections?.injuries?.previous]].filter(([, t]) => (t || '').trim()),
      discomforts,
      exercises, wellness, rpe,
      markMap: markData?.map || new Map(),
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
    else if (it.type === 'test') scrollTo('sg-marks');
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

  const exOptions = view.exercises.filter(e => !chosen.some(c => c.id === e.exerciseId)).map(e => ({ value: e.exerciseId, label: e.name || 'Ejercicio' }));
  const setChosen = (ids) => setPicked(ids);
  // Primero los medibles, con su barra; después los de texto.
  const shownGoals = activeGoalsSorted(data.goals).sort((a, b) => goalMeasurable(b) - goalMeasurable(a));
  const closedGoals = data.goals.length > shownGoals.length;
  const hasInjuryData = view.injuries.length > 0 || view.discomforts.length > 0;

  return (
    <div className="sg">
      <div className="sg__four">
        <InfoCard title="Objetivos" color="var(--green)" onMore={() => setGoalsList(true)} forceMore={closedGoals} action={
          <button type="button" className="sg__plus" onClick={() => setGoalForm({})} aria-label="Añadir objetivo" title="Añadir objetivo"><Plus size={16} strokeWidth={2} aria-hidden="true" /></button>
        }>
          {shownGoals.length > 0 && (
            <ul className="gmini__list">
              {shownGoals.map(g => <GoalMini key={g.id} goal={g} ctx={view.goalCtx} onEdit={(x) => setGoalForm({ goal: x })} onReached={() => setGoalsList(true)} />)}
            </ul>
          )}
          {view.goals && <p className="sg__text" data-clip>{view.goals}</p>}
          {shownGoals.length === 0 && !view.goals && <Empty>Sin objetivos.</Empty>}
        </InfoCard>
        <InfoCard title="Lesiones y molestias" color="var(--orange)" onMore={() => setInjuriesOpen(true)}>
          {!hasInjuryData ? <Empty>Sin lesiones ni molestias.</Empty> : (
            <>
              {view.injuries.map(([l, t]) => <p key={l} className="sg__text"><span className="sg__muted">{l}:</span> {t.trim()}</p>)}
              {view.discomforts.map((d, i) => <p key={i} className="sg__text"><span className="sg__muted">{dayMonth(d.date)}:</span> {d.text}</p>)}
            </>
          )}
        </InfoCard>
        <InfoCard title="Bienestar" color="var(--green)">
          {view.wellness.length === 0 ? <Empty>Sin respuestas todavía.</Empty>
            : <SessionBars items={view.wellness} max={5} colorOf={wellnessColor} ariaLabel="Bienestar de las últimas sesiones, de 1 a 5" />}
        </InfoCard>
        <InfoCard title="Dureza del entrenamiento">
          {view.rpe.length === 0 ? <Empty>Sin sesiones todavía.</Empty>
            : <SessionBars items={view.rpe} max={10} colorOf={rpeColor} ariaLabel="Dureza (RPE) de las últimas sesiones, de 1 a 10" />}
        </InfoCard>
      </div>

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
        <section className="sg__card sg__card--fold" aria-label="Línea de tiempo">
          <button type="button" className="sg__fold" onClick={() => setTlExpanded(o => !o)} aria-expanded={tlExpanded}>
            <span className="sg__bar" style={{ background: 'var(--gray-400)' }} aria-hidden="true" />
            <span className="sg__title">Línea de tiempo <span className="sg__muted">{view.timeline.length}</span></span>
            {tlExpanded ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
          </button>
          {tlExpanded && (
            <>
              <TimelineList items={latestPerType(view.timeline, 8).slice(0, 8)} onOpen={openMilestone} />
              {view.timeline.length > 8 && <button type="button" className="gl__link" onClick={() => setTlAll(true)}>Ver todo</button>}
            </>
          )}
        </section>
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
      {injuriesOpen && (
        <InfoWindow title="Lesiones y molestias" onClose={() => setInjuriesOpen(false)}>
          {view.injuries.map(([l, t]) => <div key={l}><h3 className="sg__label">{l}</h3><p className="sg__full">{t.trim()}</p></div>)}
          {view.discomforts.length > 0 && (
            <div>
              <h3 className="sg__label">Marcadas por el deportista</h3>
              <ul className="sg__list">{view.discomforts.map((d, i) => <li key={i}><span className="sg__muted">{dayMonth(d.date)}</span> {d.text}</li>)}</ul>
            </div>
          )}
        </InfoWindow>
      )}
      {goalsList && (
        <GoalsListModal goals={data.goals} text={view.goals} ctx={view.goalCtx} onClose={() => setGoalsList(false)}
          onEdit={(g) => { setGoalsList(false); setGoalForm({ goal: g, back: true }); }} onAchieve={achieveGoal}
          onAdd={() => { setGoalsList(false); setGoalForm({}); }} />
      )}
    </div>
  );
}
