import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { storage } from '../services/storage';
import FilterSelect from './ui/FilterSelect';
import { toDateKey } from '../utils/dateUtils';
import { parseKey } from './today/todayUtils';
import { exercisesWithData, buildSessions, teamRow } from '../utils/loadAnalytics';
import './TeamLoads.css';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dayMonth = (key) => { const d = parseKey(key); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const fmt = (v, suffix = '') => (v === null || v === undefined ? '—' : `${String(Math.round(v * 10) / 10).replace('.', ',')}${suffix}`);
const fmtInt = (v) => (v === null || v === undefined ? '—' : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'));

const COLUMNS = [
  { key: 'name', label: 'Deportista', left: true },
  { key: 'e1rm', label: '1RM estimado' },
  { key: 'change', label: 'Cambio 4 sem.' },
  { key: 'meanTonnage', label: 'Tonelaje semanal' },
  { key: 'meanRir', label: 'RIR medio' },
  { key: 'lastDate', label: 'Última sesión' },
  { key: 'spark', label: '12 semanas', nosort: true }
];

/* Miniatura de 12 semanas del 1RM estimado (sin ejes: solo la forma). */
function Spark({ values }) {
  const pts = values.map((v, i) => ({ v, i })).filter(p => p.v !== null);
  if (pts.length === 0) return <span className="tl__none">—</span>;
  const W = 96, H = 28;
  const lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
  const x = (i) => 3 + (i * (W - 6)) / (values.length - 1);
  const y = (v) => (hi === lo ? H / 2 : H - 4 - ((v - lo) / (hi - lo)) * (H - 8));
  let d = '', pen = false;
  values.forEach((v, i) => { if (v === null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
  return (
    <svg width={W} height={H} role="img" aria-label={`1RM estimado de las últimas 12 semanas: de ${fmt(pts[0].v)} a ${fmt(pts[pts.length - 1].v)} kg`}>
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {pts.map(p => <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r="2" fill="var(--accent)" />)}
    </svg>
  );
}

/* Vista "Cargas" de Clientes: un ejercicio y, en cada fila, un deportista.
   Los deportistas son los que deja el filtro de Grupo/Entrenador de arriba. */
export default function TeamLoads({ clients, onOpen }) {
  const [state, setState] = useState('loading');
  const [resultsBy, setResultsBy] = useState(new Map());
  const [exercises, setExercises] = useState([]);
  const [exerciseId, setExerciseId] = useState(null);
  const [sort, setSort] = useState({ key: 'name', dir: 'asc' });

  const ids = useMemo(() => clients.map(c => String(c.id)).sort().join(','), [clients]);

  useEffect(() => {
    let alive = true;
    setState('loading');
    Promise.all([
      storage.getExercises(),
      ...clients.map(c => storage.getWorkoutResults(c.id).then(r => [String(c.id), r]).catch(err => { console.error('Cargas', err); return [String(c.id), []]; }))
    ]).then(([exs, ...pairs]) => {
      if (!alive) return;
      setExercises(exs); setResultsBy(new Map(pairs)); setState('ready');
    }).catch(err => { console.error(err); if (alive) setState('error'); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const exById = useMemo(() => new Map(exercises.map(e => [String(e.id), e])), [exercises]);

  const options = useMemo(() => {
    const map = new Map();
    resultsBy.forEach(res => exercisesWithData(res).forEach(d => {
      const cur = map.get(d.exerciseId) || { ...d, sessions: 0 };
      cur.sessions += d.sessions; map.set(d.exerciseId, cur);
    }));
    return [...map.values()]
      .map(d => ({ value: d.exerciseId, label: exById.get(d.exerciseId)?.name || d.name || 'Ejercicio', group: exById.get(d.exerciseId)?.trackLoads === true ? 'tracked' : 'other' }))
      .sort((a, b) => (a.group === b.group ? a.label.localeCompare(b.label, 'es') : a.group === 'tracked' ? -1 : 1));
  }, [resultsBy, exById]);

  const current = options.some(o => o.value === exerciseId) ? exerciseId : (options[0]?.value ?? null);
  const todayKey = toDateKey(new Date());

  const rows = useMemo(() => {
    if (!current) return [];
    const list = clients.map(c => {
      const sessions = buildSessions(resultsBy.get(String(c.id)) || [], current);
      return { id: c.id, name: `${c.firstName || ''} ${c.lastName || ''}`.trim(), ...teamRow(sessions, todayKey), has: sessions.length > 0 };
    });
    const dir = sort.dir === 'asc' ? 1 : -1;
    return list.sort((a, b) => {
      // Sin datos siempre al final, ordenen como ordenen.
      if (a.has !== b.has) return a.has ? -1 : 1;
      const va = a[sort.key], vb = b[sort.key];
      if (va === null || va === undefined) return vb === null || vb === undefined ? 0 : 1;
      if (vb === null || vb === undefined) return -1;
      return (typeof va === 'string' ? va.localeCompare(vb, 'es') : va - vb) * dir || a.name.localeCompare(b.name, 'es');
    });
  }, [clients, resultsBy, current, todayKey, sort]);

  const toggleSort = (key) => setSort(s => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }));

  if (state === 'loading') return <p className="tl__state" role="status">Cargando cargas del equipo…</p>;
  if (state === 'error') return <p className="tl__state" role="alert">No se pudieron cargar las cargas.</p>;

  return (
    <section className="tl" aria-label="Cargas del equipo">
      <div className="tl__top">
        <FilterSelect
          className="tl__filter"
          placeholder={options.length ? 'Ejercicio' : 'Sin ejercicios con kg y repeticiones'}
          ariaLabel="Ejercicio"
          searchPlaceholder="Buscar ejercicio…"
          value={current}
          options={options}
          groups={[{ id: 'tracked', label: 'Con seguimiento de cargas' }, { id: 'other', label: 'Otros ejercicios' }]}
          clearable={false}
          onChange={v => setExerciseId(v == null ? null : String(v))}
        />
        <span className="tl__hint">Pulsa un deportista para ver su pestaña Cargas.</span>
      </div>

      {options.length === 0 ? (
        <p className="tl__state">Ningún deportista ha anotado todavía kg y repeticiones.</p>
      ) : (
        <div className="tl__wrap">
          <table className="tl__table">
            <thead>
              <tr>
                {COLUMNS.map(c => (
                  <th key={c.key} className={c.left ? 'tl__left' : ''} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    {c.nosort ? c.label : (
                      <button type="button" className="tl__sort" onClick={() => toggleSort(c.key)}>
                        {c.label}
                        {sort.key === c.key && (sort.dir === 'asc' ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />)}
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} className={r.has ? '' : 'tl__row--empty'}>
                  <td className="tl__left"><button type="button" className="tl__name" onClick={() => onOpen(r.id)}>{r.name}</button></td>
                  <td>{fmt(r.e1rm, ' kg')}{r.e1rm !== null && !r.e1rmReliable ? '*' : ''}</td>
                  <td className={r.change > 0 ? 'tl__up' : r.change < 0 ? 'tl__down' : ''}>{r.change === null ? '—' : `${r.change > 0 ? '+' : ''}${fmt(r.change)} kg`}</td>
                  <td>{r.meanTonnage === null ? '—' : `${fmtInt(r.meanTonnage)} kg`}</td>
                  <td>{fmt(r.meanRir)}</td>
                  <td>{r.lastDate ? dayMonth(r.lastDate) : '—'}</td>
                  <td><Spark values={r.spark} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tl__note">* 1RM menos fiable: la última serie no tiene RIR. Tonelaje y RIR son la media de las últimas 12 semanas.</p>
        </div>
      )}
    </section>
  );
}
