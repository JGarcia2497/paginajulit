import { useCallback, useEffect, useMemo, useState } from 'react';
import { storage } from '../services/storage';
import { toDateKey } from '../utils/dateUtils';
import { sessionState, SESSION_STATES } from '../utils/sessionStatus';
import { formatShortDay } from './today/todayUtils';
import { exercisesWithData, buildSessions } from '../utils/loadAnalytics';
import { oneRmOf } from '../utils/marks';
import { adherence30, nextSession, meanRpe, tonnageWeeks, activityWeeks, currentProgram, lastTests } from '../utils/clientSummary';
import { goalCurrent, goalProgress } from '../utils/goals';
import FilterSelect from './ui/FilterSelect';
import BarChart from './charts/BarChart';
import LineChart from './charts/LineChart';
import ActivityStrip from './charts/ActivityStrip';
import AssignmentDetailModal from './AssignmentDetailModal';
import './ClientSummary.css';

/* Pestaña "Resumen" de la ficha: lo que el entrenador necesita ver al abrirla.
   Los datos se piden en paralelo; cada bloque se oculta si aún no hay datos
   (sin tarjetas vacías ni "N/A"). Las cifras salen de utils/clientSummary.js. */

const shift = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return toDateKey(d); };
const nf = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });
const fmtNum = (v) => nf.format(v);
const fmtShort = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d)).replace('.', '');
};

const ok = (p) => p.catch(err => { console.error(err); return null; });

export default function ClientSummary({ client, onOpenTab }) {
  const [data, setData] = useState(null);
  const [detail, setDetail] = useState(null);
  const [exerciseId, setExerciseId] = useState(null);
  const today = toDateKey(new Date());

  const load = useCallback(async () => {
    const [events, results, markData, testResults, definitions, programAssignments, programs, goals, limitations] = await Promise.all([
      ok(storage.getCalendarEvents({ startDate: shift(-84), endDate: shift(120), clientId: client.id, includeCoachInfo: false })),
      ok(storage.getWorkoutResults(client.id)),
      ok(storage.getClientMarkData(client.id)),
      ok(storage.getTestResults(client.id)),
      ok(storage.getTestDefinitions()),
      ok(storage.getProgramAssignments(client.id)),
      ok(storage.getPrograms()),
      ok(storage.getClientGoals(client.id)),
      ok(storage.getClientLimitations(client.id)),
    ]);
    setData({
      events: (events || []).filter(e => e.type === 'workout' || e.type === 'free_session').map(e => ({ ...e, state: sessionState({ status: e.status, date: e.date, type: e.type }, toDateKey(new Date())) })).filter(e => e.state),
      results: results || [],
      markMap: markData?.map || new Map(),
      testResults: testResults || [],
      definitions: definitions || [],
      programAssignments: programAssignments || [],
      programs: programs || [],
      goals: goals || [],
      limitations: limitations || [],
    });
  }, [client.id]);

  useEffect(() => { load(); }, [load]);

  const view = useMemo(() => {
    if (!data) return null;
    const { events, results, markMap } = data;
    const adh = adherence30(events, today);
    const next = nextSession(events, today);
    const rpe = meanRpe(events);
    const exercises = exercisesWithData(results).sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name, 'es'));
    const tonnage = tonnageWeeks(results, today, 12);
    const weeks = activityWeeks(events, today);
    const program = currentProgram(data.programAssignments, data.programs, today);
    const tests = lastTests(data.definitions, data.testResults);
    const next2 = events.filter(e => e.state === 'scheduled' && e.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 2);
    const last3 = events.filter(e => e.state === 'completed').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    const ctx = { testResults: data.testResults, definitions: data.definitions, markMap };
    const goals = data.goals.filter(g => g.status === 'active').map(g => {
      const cur = goalCurrent(g, ctx);
      return { ...g, cur, pct: goalProgress(g, cur) };
    });
    const limitations = data.limitations.filter(l => l.status === 'active').sort((a, b) => String(b.since || '').localeCompare(String(a.since || '')));
    return { goals, limitations, adh, next, rpe, exercises, tonnage, weeks, program, tests, sessions: [...next2, ...last3], markMap };
  }, [data, today]);

  const currentExercise = view?.exercises.find(e => e.exerciseId === exerciseId) || view?.exercises[0] || null;
  const oneRm = useMemo(() => {
    if (!view || !currentExercise) return null;
    const id = currentExercise.exerciseId;
    const sessions = buildSessions(data.results, id, { markOneRm: oneRmOf(view.markMap, id) });
    const points = sessions.filter(s => s.e1rm !== null).map(s => ({ date: s.date, value: s.e1rm }));
    const entry = view.markMap.get(id);
    const marks = entry ? [entry.latest, ...entry.history].filter(m => m?.date).map(m => ({ date: String(m.date).slice(0, 10), value: Number(m.value), tooltip: `Marca · ${fmtShort(String(m.date).slice(0, 10))}` })) : [];
    return { points, marks };
  }, [view, currentExercise, data]);

  if (!data || !view) {
    return (
      <div className="cs__skeleton" role="status" aria-label="Cargando el resumen">
        <span className="cs__sk-strip" /><span /><span />
      </div>
    );
  }

  const figures = [];
  if (view.adh) figures.push({ key: 'adh', label: 'Adherencia 30 días', value: `${view.adh.pct} %`, aux: `${view.adh.done} de ${view.adh.total}`, color: view.adh.pct >= 80 ? 'var(--green)' : 'var(--orange)' });
  if (view.next) figures.push({ key: 'next', label: 'Próxima sesión', value: formatShortDay(view.next.date), aux: view.next.title, color: 'var(--accent)' });
  if (view.rpe) figures.push({ key: 'rpe', label: 'RPE medio', value: fmtNum(view.rpe.value), aux: `últimas ${view.rpe.count} sesiones`, color: 'var(--gray-400)' });

  if (view.limitations.length) {
    const zones = [...new Set(view.limitations.map(l => l.zone).filter(Boolean))];
    figures.push({ key: 'lim', label: 'Molestias activas', value: String(view.limitations.length), aux: zones.join(', ') || view.limitations.map(l => l.title).join(', '), color: 'var(--orange)' });
  }

  const hasTonnage = view.tonnage.some(w => w.tonnage > 0);
  const hasActivity = view.weeks.some(w => w.status !== 'none');
  const hasGoals = view.goals.length > 0 || view.limitations.length > 0;
  const hasTop = view.tests.length > 0 || hasGoals;

  if (!figures.length && !hasTop && !view.exercises.length && !hasTonnage && !hasActivity && !view.program && !view.sessions.length) {
    return <p className="cs__empty">Todavía no hay datos de este cliente. Aparecerán aquí cuando tenga sesiones.</p>;
  }

  return (
    <div className="cs">
      {figures.length > 0 && (
        <div className="cs__figs">
          {figures.map(f => (
            <div key={f.key} className="cs__fig">
              <span className="cs__bar" style={{ background: f.color }} aria-hidden="true" />
              <span className="cs__fig-label">{f.label}</span>
              <span className="cs__fig-value">{f.value}</span>
              <span className="cs__fig-aux">{f.aux}</span>
            </div>
          ))}
        </div>
      )}

      {hasTop && (
        <div className="cs__cols">
          {hasGoals && (
            <section className="cs__card" aria-label="Objetivos y limitantes">
              <header className="cs__card-head">
                <h3 className="cs__card-title">Objetivos y limitantes</h3>
                <button type="button" className="cs__link" onClick={() => onOpenTab('valoracion')}>Valoración</button>
              </header>
              {view.goals.length > 0 && (
                <ul className="cs__goals">
                  {view.goals.map(g => (
                    <li key={g.id} className="cs__goal">
                      <span className="cs__goal-name">{g.title}</span>
                      <span className="cs__muted">
                        {g.type === 'text' ? g.targetText : `${g.startValue !== null ? fmtNum(g.startValue) : '—'} → ${fmtNum(g.targetValue)}${g.unit ? ` ${g.unit}` : ''}`}
                      </span>
                      {g.pct !== null && (
                        <div className="cs__progress" role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Progreso de ${g.title}`}><span style={{ width: `${g.pct}%` }} /></div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {view.limitations.length > 0 && (
                <ul className="cs__chips" aria-label="Limitantes activas">
                  {view.limitations.map(l => (
                    <li key={l.id} className="cs__chip">
                      <strong>{l.title}</strong>
                      {(l.zone || l.since) && <span>{[l.zone, l.since ? `desde ${fmtShort(l.since)}` : ''].filter(Boolean).join(' · ')}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {view.tests.length > 0 && (
          <section className="cs__card" aria-label="Últimos tests">
            <header className="cs__card-head">
              <h3 className="cs__card-title">Últimos tests</h3>
              <button type="button" className="cs__link" onClick={() => onOpenTab('valoracion')}>Valoración</button>
            </header>
            <table className="cs__table">
              <thead><tr><th scope="col">Test</th><th scope="col">Actual</th><th scope="col">Anterior</th><th scope="col">Cambio</th></tr></thead>
              <tbody>
                {view.tests.map(t => (
                  <tr key={t.id}>
                    <th scope="row">{t.name}</th>
                    <td>{fmtNum(t.current)}{t.unit ? ` ${t.unit}` : ''}</td>
                    <td className="cs__muted">{t.previous !== null ? fmtNum(t.previous) : '—'}</td>
                    <td className={t.better === 'mejora' ? 'cs__up' : t.better === 'empeora' ? 'cs__down' : 'cs__muted'}>
                      {t.change === null ? '—' : `${t.change > 0 ? '+' : ''}${fmtNum(t.change)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          )}
        </div>
      )}

      {(view.exercises.length > 0 || hasTonnage) && (
        <div className="cs__cols">
          {view.exercises.length > 0 && currentExercise && oneRm && (
            <section className="cs__card" aria-label="1RM estimado">
              <header className="cs__card-head">
                <h3 className="cs__card-title">1RM estimado</h3>
                <FilterSelect
                  size="sm"
                  className="cs__ex-select"
                  ariaLabel="Ejercicio"
                  placeholder="Ejercicio"
                  clearable={false}
                  value={currentExercise.exerciseId}
                  options={view.exercises.map(e => ({ value: e.exerciseId, label: e.name || 'Ejercicio' }))}
                  onChange={v => v && setExerciseId(v)}
                />
              </header>
              <LineChart
                points={oneRm.points}
                marks={oneRm.marks}
                unit="kg"
                formatValue={fmtNum}
                formatDate={(k) => fmtShort(k)}
                ariaLabel={`1RM estimado de ${currentExercise.name}`}
              />
              {oneRm.marks.length > 0 && <p className="cs__note">Los rombos naranjas son las Marcas registradas.</p>}
            </section>
          )}
          {hasTonnage && (
            <section className="cs__card" aria-label="Tonelaje semanal">
              <header className="cs__card-head"><h3 className="cs__card-title">Tonelaje semanal</h3><span className="cs__muted">12 semanas</span></header>
              <BarChart
                data={view.tonnage.map(w => ({ label: fmtShort(w.weekKey), value: w.tonnage, tooltip: `Semana del ${fmtShort(w.weekKey)}` }))}
                formatValue={(v) => `${new Intl.NumberFormat('es').format(v)} kg`}
                ariaLabel="Tonelaje de las últimas 12 semanas"
              />
            </section>
          )}
        </div>
      )}

      {(hasActivity || view.program) && (
        <section className="cs__card" aria-label="Actividad">
          <header className="cs__card-head"><h3 className="cs__card-title">Actividad</h3><span className="cs__muted">12 semanas atrás y 4 por delante</span></header>
          {hasActivity && <ActivityStrip weeks={view.weeks} />}
          {view.program && (
            <div className="cs__program">
              <div className="cs__program-head">
                <span className="cs__program-name">{view.program.name}</span>
                <span className="cs__muted">{view.program.weeks ? `semana ${view.program.week} de ${view.program.weeks}` : `semana ${view.program.week}`}</span>
              </div>
              <div className="cs__progress" role="progressbar" aria-valuenow={view.program.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Avance del programa">
                <span style={{ width: `${view.program.pct}%` }} />
              </div>
            </div>
          )}
        </section>
      )}

      {view.sessions.length > 0 && (
        <section className="cs__card" aria-label="Sesiones">
          <header className="cs__card-head">
            <h3 className="cs__card-title">Sesiones</h3>
            <button type="button" className="cs__link" onClick={() => onOpenTab('historial')}>Historial</button>
          </header>
          <ul className="cs__sessions">
            {view.sessions.map(e => (
              <li key={e.id}>
                <button type="button" className="cs__session" onClick={() => e.type === 'workout' ? setDetail(e) : onOpenTab('historial')}>
                  <span className="cs__bar" style={{ background: SESSION_STATES[e.state].color }} aria-hidden="true" />
                  <span className="cs__session-date">{formatShortDay(e.date)}</span>
                  <span className="cs__session-name">{e.title}</span>
                  <span className="cs__session-aux">{e.state === 'completed' && e.rpe != null ? `RPE ${e.rpe}` : SESSION_STATES[e.state].label}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {detail && <AssignmentDetailModal event={detail} readOnly onClose={() => setDetail(null)} />}
    </div>
  );
}
