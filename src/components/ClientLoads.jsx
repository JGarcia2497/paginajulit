import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import { storage, KEYS } from '../services/storage';
import { toast } from '../utils/toast';
import FilterSelect from './ui/FilterSelect';
import SegmentedControl from './ui/SegmentedControl';
import Chart from './ui/Chart';
import { categoryColor } from '../utils/categoryColors';
import { getExerciseCategoryIds, sortByName } from '../utils/exerciseCatalog';
import { oneRmOf } from '../utils/marks';
import { toDateKey } from '../utils/dateUtils';
import { parseKey, addDaysKey } from './today/todayUtils';
import {
  PERIODS, ZONES, exercisesWithData, buildSessions, inPeriod, weeklySummary, recordsByReps,
  summaryNumbers, bestEstimate, sessionsToCsv
} from '../utils/loadAnalytics';
import './ClientTracking.css';
import './ClientLoads.css';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dayMonth = (key) => { const d = parseKey(key); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const fmt = (v, suffix = '') => (v === null || v === undefined ? '—' : `${String(Math.round(v * 10) / 10).replace('.', ',')}${suffix}`);
const fmtInt = (v) => (v === null || v === undefined ? '—' : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
const ZONE_COLORS = ['var(--green)', 'var(--accent)', 'var(--orange)', 'var(--red)'];
const WEEK_METRICS = [{ value: 'tonnage', label: 'Tonelaje' }, { value: 'effective', label: 'Series efectivas' }];

/* Pestaña "Cargas" de la ficha del cliente: progreso de un ejercicio con
   1RM estimado, tonelaje, series efectivas y zonas de intensidad. Todas las
   cifras salen de utils/loadAnalytics.js. */
export default function ClientLoads({ clientId, onMarkSaved }) {
  const [state, setState] = useState('loading');
  const [results, setResults] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [categories, setCategories] = useState([]);
  const [markMap, setMarkMap] = useState(new Map());
  const [exerciseId, setExerciseId] = useState(null);
  const [catFilter, setCatFilter] = useState(null);
  const [period, setPeriod] = useState('12');
  const [metric, setMetric] = useState('tonnage');
  const [showTable, setShowTable] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [res, exs, cats, marks] = await Promise.all([
        storage.getWorkoutResults(clientId),
        storage.getExercises(),
        storage.getEntities(KEYS.EX_CATEGORIES),
        storage.getClientMarkData(clientId)
      ]);
      setResults(res); setExercises(exs); setCategories(sortByName(cats)); setMarkMap(marks.map);
      setState('ready');
    } catch (err) {
      console.error('Error cargando las cargas', err);
      setState('error');
    }
  }, [clientId]);
  useEffect(() => { load(); }, [load]);

  const exById = useMemo(() => new Map(exercises.map(e => [String(e.id), e])), [exercises]);

  // Ejercicios con datos; los de seguimiento primero.
  const options = useMemo(() => exercisesWithData(results)
    .map(d => ({ ...d, lib: exById.get(d.exerciseId) }))
    .filter(d => !catFilter || (d.lib && getExerciseCategoryIds(d.lib).includes(String(catFilter))))
    .sort((a, b) => (b.lib?.trackLoads === true) - (a.lib?.trackLoads === true) || (a.lib?.name || a.name).localeCompare(b.lib?.name || b.name, 'es'))
    .map(d => ({ value: d.exerciseId, label: d.lib?.name || d.name || 'Ejercicio', group: d.lib?.trackLoads === true ? 'tracked' : 'other' })),
  [results, exById, catFilter]);

  const current = options.some(o => o.value === exerciseId) ? exerciseId : (options[0]?.value ?? null);
  const lib = current ? exById.get(current) : null;
  const name = options.find(o => o.value === current)?.label || '';
  const markOneRm = current ? oneRmOf(markMap, current) : null;
  const todayKey = toDateKey(new Date());

  const all = useMemo(() => (current ? buildSessions(results, current, { markOneRm }) : []), [results, current, markOneRm]);
  const sessions = useMemo(() => inPeriod(all, period, todayKey), [all, period, todayKey]);
  const numbers = useMemo(() => summaryNumbers(sessions, todayKey), [sessions, todayKey]);
  const records = useMemo(() => recordsByReps(sessions), [sessions]);
  const best = useMemo(() => bestEstimate(all), [all]);

  // Semanas seguidas (las vacías a cero) para los gráficos semanales
  const weeks = useMemo(() => {
    const w = weeklySummary(sessions);
    if (w.length === 0) return [];
    const by = new Map(w.map(x => [x.weekKey, x]));
    const out = [];
    for (let k = w[0].weekKey; k <= w[w.length - 1].weekKey; k = addDaysKey(k, 7)) {
      out.push(by.get(k) || { weekKey: k, sessions: 0, sets: 0, effectiveSets: 0, reps: 0, tonnage: 0, meanPct: null, meanRir: null, zones: { z1: 0, z2: 0, z3: 0, z4: 0 } });
    }
    return out;
  }, [sessions]);

  const catId = lib ? getExerciseCategoryIds(lib)[0] : null;
  const lineColor = catId ? categoryColor(catId, categories) : 'var(--accent)';

  if (state === 'loading') return <p className="trk__state" role="status">Cargando…</p>;
  if (state === 'error') return <p className="trk__state" role="alert">No se pudieron cargar las cargas.</p>;

  const e1rms = sessions.map(s => s.e1rm).filter(v => v !== null);
  const loads = sessions.map(s => s.maxLoad);
  const lo = Math.min(...e1rms, ...loads), hi = Math.max(...e1rms, ...loads);
  const domain = sessions.length ? [Math.max(0, Math.floor((lo * 0.9) / 5) * 5), Math.ceil((hi * 1.05) / 5) * 5] : undefined;
  const pctMax = Math.max(100, ...weeks.map(w => w.meanPct || 0));

  const handleExport = () => {
    const blob = new Blob(['﻿' + sessionsToCsv(sessions, name)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `cargas-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'ejercicio'}.csv`;
    a.click(); URL.revokeObjectURL(url);
  };

  const handleSaveMark = async () => {
    setSaving(true);
    try {
      await storage.saveClientMark({ clientId, exerciseId: current, exerciseName: name, value: Math.round(best.e1rm * 2) / 2, date: todayKey });
      toast.success('Marca guardada');
      onMarkSaved?.();
      await load();
    } catch (err) {
      toast.error(err.message || 'No se pudo guardar la marca.');
    } finally { setSaving(false); }
  };

  const groups = [{ id: 'tracked', label: 'Con seguimiento de cargas' }, { id: 'other', label: 'Otros ejercicios' }];
  const stat = (label, value, hint) => (
    <div className="ld__stat">
      <span className="ld__stat-label">{label}</span>
      <strong className="ld__stat-value">{value}</strong>
      {hint && <span className="ld__stat-hint">{hint}</span>}
    </div>
  );

  return (
    <div className="trk ld">
      <div className="ld__filters">
        <FilterSelect
          className="ld__filter"
          placeholder="Categoría"
          ariaLabel="Filtrar ejercicios por categoría"
          searchPlaceholder="Buscar categoría…"
          value={catFilter}
          options={categories.map(c => ({ value: String(c.id), label: c.name }))}
          onChange={v => setCatFilter(v == null ? null : String(v))}
        />
        <FilterSelect
          className="ld__filter ld__filter--wide"
          placeholder={options.length ? 'Ejercicio' : 'Sin ejercicios con kg y repeticiones'}
          ariaLabel="Ejercicio"
          searchPlaceholder="Buscar ejercicio…"
          value={current}
          options={options}
          groups={groups}
          clearable={false}
          onChange={v => setExerciseId(v == null ? null : String(v))}
        />
        <SegmentedControl ariaLabel="Periodo" options={PERIODS} value={period} onChange={setPeriod} />
      </div>

      {options.length === 0 ? (
        <section className="trk__card"><p className="trk__state">Todavía no hay series con kg y repeticiones. Marca ejercicios con seguimiento de cargas en la biblioteca para que el deportista las anote.</p></section>
      ) : sessions.length === 0 ? (
        <section className="trk__card"><p className="trk__state">Sin sesiones de este ejercicio en el periodo elegido.</p></section>
      ) : (
        <>
          <div className="ld__stats">
            {stat('1RM estimado', fmt(numbers.e1rm, ' kg'),
              numbers.e1rmChange !== null ? `${numbers.e1rmChange > 0 ? '+' : ''}${fmt(numbers.e1rmChange)} kg en el periodo` : (numbers.e1rm !== null && !numbers.e1rmReliable ? 'menos fiable (sin RIR)' : ' '))}
            {stat('Tonelaje semana pasada', numbers.lastWeekTonnage === null ? '—' : `${fmtInt(numbers.lastWeekTonnage)} kg`)}
            {stat('% 1RM medio', numbers.meanPct === null ? '—' : fmt(numbers.meanPct, ' %'), markOneRm ? `sobre su marca de ${fmt(markOneRm)} kg` : 'sobre su mejor estimado')}
            {stat('RIR medio', fmt(numbers.meanRir), numbers.meanRir === null ? 'sin RIR anotado' : ' ')}
          </div>

          {!markOneRm && best && (
            <div className="ld__proposal" role="note">
              <span>Sin 1RM en Marcas. Su mejor estimado es <strong>{fmt(Math.round(best.e1rm * 2) / 2)} kg</strong>{best.reliable ? '' : ' (menos fiable: sin RIR)'}.</span>
              <button type="button" className="mk__btn" onClick={handleSaveMark} disabled={saving}>Guardar como marca</button>
            </div>
          )}

          <section className="trk__card" aria-labelledby="ld-c1">
            <header className="trk__head">
              <h3 id="ld-c1" className="trk__title">1RM estimado y carga máxima</h3>
              <span className="trk__meta">por sesión · {name}</span>
            </header>
            <Chart
              height={220}
              labels={sessions.map(s => dayMonth(s.date))}
              leftDomain={domain}
              formatLeft={(v) => String(Math.round(v))}
              lines={[
                { id: 'e1', label: '1RM estimado', color: lineColor, values: sessions.map(s => s.e1rm), dots: true },
                { id: 'mx', label: 'Carga máxima', color: 'var(--gray-500)', values: sessions.map(s => s.maxLoad), onlyDots: true }
              ]}
              formatValue={(s, v) => `${fmt(v)} kg`}
              tooltipTitle={(i) => sessions[i].date.split('-').reverse().join('/')}
              tooltipExtra={(i) => [
                `${sessions[i].sets} series · ${sessions[i].reps} reps · ${fmtInt(sessions[i].tonnage)} kg`,
                `% 1RM medio: ${fmt(sessions[i].meanPct)} · RIR medio: ${fmt(sessions[i].meanRir)}`,
                ...(sessions[i].e1rm !== null && !sessions[i].e1rmReliable ? ['1RM menos fiable (sin RIR)'] : [])
              ]}
              ariaLabel={`1RM estimado y carga máxima de ${name} por sesión`}
            />
          </section>

          <section className="trk__card" aria-labelledby="ld-c2">
            <header className="trk__head">
              <h3 id="ld-c2" className="trk__title">{metric === 'tonnage' ? 'Tonelaje semanal' : 'Series efectivas por semana'}</h3>
              <SegmentedControl ariaLabel="Qué enseñar por semana" options={WEEK_METRICS} value={metric} onChange={setMetric} />
            </header>
            <Chart
              height={220}
              labels={weeks.map(w => dayMonth(w.weekKey))}
              rightDomain={[0, pctMax]}
              formatRight={(v) => `${Math.round(v)} %`}
              formatLeft={(v) => (metric === 'tonnage' ? fmtInt(v) : String(Math.round(v)))}
              bars={[{ id: 'm', label: metric === 'tonnage' ? 'Tonelaje (kg)' : 'Series efectivas', color: 'var(--accent-ink)', values: weeks.map(w => (metric === 'tonnage' ? w.tonnage : w.effectiveSets)) }]}
              lines={[{ id: 'pct', label: '% 1RM medio', color: 'var(--orange)', axis: 'right', dots: true, values: weeks.map(w => w.meanPct) }]}
              formatValue={(s, v) => (s.id === 'pct' ? `${fmt(v)} %` : (metric === 'tonnage' ? `${fmtInt(v)} kg` : String(v)))}
              tooltipTitle={(i) => `Semana del ${dayMonth(weeks[i].weekKey)}`}
              tooltipExtra={(i) => [`${weeks[i].sessions} ${weeks[i].sessions === 1 ? 'sesión' : 'sesiones'} · ${weeks[i].sets} series · ${weeks[i].reps} reps`]}
              ariaLabel={`${metric === 'tonnage' ? 'Tonelaje' : 'Series efectivas'} semanal de ${name} con el % 1RM medio`}
            />
          </section>

          <section className="trk__card" aria-labelledby="ld-c3">
            <header className="trk__head">
              <h3 id="ld-c3" className="trk__title">Repeticiones por zona de intensidad</h3>
              <span className="trk__meta">% del 1RM</span>
            </header>
            <Chart
              height={200}
              stacked
              labels={weeks.map(w => dayMonth(w.weekKey))}
              formatLeft={(v) => String(Math.round(v))}
              bars={ZONES.map((z, k) => ({ id: z.id, label: z.label, color: ZONE_COLORS[k], values: weeks.map(w => w.zones[z.id]) }))}
              formatValue={(s, v) => `${v} reps`}
              tooltipTitle={(i) => `Semana del ${dayMonth(weeks[i].weekKey)}`}
              ariaLabel={`Repeticiones de ${name} por zona de intensidad y semana`}
              emptyText="Sin % 1RM: hace falta una Marca o sesiones previas con 1RM estimado."
            />
          </section>

          <section className="trk__card" aria-labelledby="ld-rec">
            <h3 id="ld-rec" className="trk__title">Récords por repeticiones</h3>
            <ul className="ld__records">
              {records.map(r => (
                <li key={r.target} className="ld__record">
                  <span className="ld__record-n">{r.target} {r.target === 1 ? 'rep' : 'reps'}</span>
                  <strong>{r.load === null ? '—' : `${fmt(r.load)} kg`}</strong>
                  {r.date && <span className="ld__record-date">{dayMonth(r.date)}</span>}
                </li>
              ))}
            </ul>
          </section>

          <section className="trk__card" aria-labelledby="ld-tab">
            <header className="trk__head">
              <h3 id="ld-tab" className="trk__title">
                <button type="button" className="ld__fold" aria-expanded={showTable} onClick={() => setShowTable(v => !v)}>
                  <ChevronDown size={16} strokeWidth={2.25} aria-hidden="true" className={showTable ? 'ld__fold-icon ld__fold-icon--open' : 'ld__fold-icon'} />
                  Sesiones ({sessions.length})
                </button>
              </h3>
              <button type="button" className="mk__btn" onClick={handleExport}>
                <Download size={14} strokeWidth={2.25} aria-hidden="true" />
                Exportar CSV
              </button>
            </header>
            {showTable && (
              <div className="ld__table-wrap">
                <table className="ld__table">
                  <thead>
                    <tr>
                      <th>Fecha</th><th>Series</th><th>Efectivas</th><th>Reps</th><th>Tonelaje</th>
                      <th>Carga media</th><th>Carga máx.</th><th>1RM est.</th><th>% 1RM</th><th>RIR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...sessions].reverse().map(s => (
                      <tr key={s.resultId}>
                        <td>{dayMonth(s.date)}</td><td>{s.sets}</td><td>{s.effectiveSets}</td><td>{s.reps}</td><td>{fmtInt(s.tonnage)}</td>
                        <td>{fmt(s.meanLoad)}</td><td>{fmt(s.maxLoad)}</td>
                        <td title={s.e1rm !== null && !s.e1rmReliable ? 'Menos fiable: sin RIR' : undefined}>{fmt(s.e1rm)}{s.e1rm !== null && !s.e1rmReliable ? '*' : ''}</td>
                        <td>{fmt(s.meanPct)}</td><td>{fmt(s.meanRir)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="trk__state">* 1RM menos fiable: la serie no tiene RIR anotado.</p>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
