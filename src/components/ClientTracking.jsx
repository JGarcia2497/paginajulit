import { useEffect, useMemo, useState } from 'react';
import { storage } from '../services/storage';
import Chart from './ui/Chart';
import { WELLNESS_ITEMS, wellnessSeries, fmtScore, lowWellness } from '../utils/wellness';
import { addDaysKey, parseKey } from './today/todayUtils';
import { checkinSummary } from '../utils/checkins';
import { toDateKey } from '../utils/dateUtils';
import { weeklyLoad, loadRatio, ratioZone, fmtRatio, LOAD_BAND, LOAD_ALERT } from '../utils/trainingLoad';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dayMonth = (key) => { const d = parseKey(key); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
import './ClientTracking.css';

/* Pestaña "Seguimiento" de la ficha del cliente: bienestar de las últimas 8
   semanas (y, más adelante, carga semanal). */
export default function ClientTracking({ clientId }) {
  const [state, setState] = useState('loading');
  const [checkins, setCheckins] = useState([]);
  const [results, setResults] = useState([]);

  useEffect(() => {
    let alive = true;
    Promise.all([storage.getClientCheckins(clientId), storage.getWorkoutResults(clientId)])
      .then(([list, res]) => { if (alive) { setCheckins(list); setResults(res); setState('ready'); } })
      .catch(err => { console.error(err); if (alive) setState('error'); });
    return () => { alive = false; };
  }, [clientId]);

  const series = useMemo(() => wellnessSeries(checkins).slice(-8), [checkins]);
  const low = useMemo(() => lowWellness(checkins), [checkins]);
  const todayKey = toDateKey(new Date());
  const load = useMemo(() => weeklyLoad(results, todayKey, 12), [results, todayKey]);
  const ratio = useMemo(() => loadRatio(results, todayKey), [results, todayKey]);
  const anyLoad = load.some(w => w.load > 0);

  if (state === 'loading') return <p className="trk__state" role="status">Cargando…</p>;
  if (state === 'error') return <p className="trk__state" role="alert">No se pudo cargar el seguimiento.</p>;

  return (
    <div className="trk">
      <section className="trk__card" aria-labelledby="trk-wellness">
        <header className="trk__head">
          <h3 id="trk-wellness" className="trk__title">Bienestar · últimas 8 semanas</h3>
          {series.length > 0 && (
            <span className="trk__meta">
              Último: {fmtScore(series[series.length - 1].score)} / 5
              {low && <span className="trk__flag"> · {Math.round(low.drop * 100)} % por debajo de su media</span>}
            </span>
          )}
        </header>
        {series.length === 0 ? (
          <p className="trk__state">Todavía no hay check-ins.</p>
        ) : (
          <Chart
            height={200}
            labels={series.map(s => dayMonth(s.weekKey))}
            leftDomain={[1, 5]}
            formatLeft={(v) => String(Math.round(v))}
            lines={[{ id: 'score', label: 'Bienestar', color: 'var(--accent-ink)', values: series.map(s => Math.round(s.score * 10) / 10), dots: true }]}
            tooltipTitle={(i) => `Semana del ${dayMonth(addDaysKey(series[i].weekKey, -6))}`}
            tooltipExtra={(i) => WELLNESS_ITEMS.map(it => `${it.label}: ${series[i].wellness?.[it.key] ?? '—'}`)}
            ariaLabel="Bienestar semanal de las últimas 8 semanas, de 1 a 5"
          />
        )}
      </section>

      <section className="trk__card" aria-labelledby="trk-load">
        <header className="trk__head">
          <h3 id="trk-load" className="trk__title">Carga de entrenamiento · últimas 12 semanas</h3>
          <span className="trk__meta">RPE × minutos de cada sesión</span>
        </header>
        {!anyLoad ? (
          <p className="trk__state">Todavía no hay sesiones con esfuerzo y duración.</p>
        ) : (
          <>
            <Chart
              height={200}
              labels={load.map(w => dayMonth(w.weekKey))}
              labelEvery={2}
              formatLeft={(v) => String(Math.round(v))}
              bars={[{ id: 'load', label: 'Carga', color: 'var(--accent-ink)', values: load.map(w => w.load) }]}
              tooltipTitle={(i) => `Semana del ${dayMonth(load[i].weekKey)}`}
              tooltipExtra={(i) => [`${load[i].sessions} ${load[i].sessions === 1 ? 'sesión' : 'sesiones'}`]}
              ariaLabel="Carga semanal de entrenamiento de las últimas 12 semanas"
            />
            <RatioMeter ratio={ratio} />
          </>
        )}
      </section>

      {checkins.length > 0 && (
        <section className="trk__card" aria-labelledby="trk-checkins">
          <h3 id="trk-checkins" className="trk__title">Check-ins</h3>
          <ul className="trk__list">
            {[...checkins].sort((a, b) => String(b.weekKey).localeCompare(String(a.weekKey))).slice(0, 12).map(c => (
              <li key={c.id} className="trk__row">
                <span className="trk__row-date">{dayMonth(c.weekKey)}</span>
                <span className="trk__row-score">{fmtScore(c.wellnessScore ?? null)}{c.wellnessScore ? ' / 5' : ''}</span>
                <span className="trk__row-text" title={checkinSummary(c)}>{checkinSummary(c) || '—'}{c.coachReply ? ` · Respuesta: ${c.coachReply}` : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* Ratio de la última semana completa frente a la media de las 4 anteriores,
   con la banda 0,8–1,3 marcada. Escala de 0 a 2. */
export function RatioMeter({ ratio }) {
  if (!ratio) return <p className="trk__state">Aún no hay 2 semanas previas con carga para calcular el ratio.</p>;
  const zone = ratioZone(ratio.ratio);
  const pos = (v) => `${Math.min(100, Math.max(0, (v / 2) * 100))}%`;
  const text = { ok: 'Dentro de la banda', low: 'Por debajo de la banda', high: 'Por encima de la banda', alert: 'Subida brusca' }[zone];
  return (
    <div className="trk__ratio">
      <div className="trk__ratio-head">
        <strong className={`trk__ratio-value trk__ratio-value--${zone}`}>{fmtRatio(ratio.ratio)}</strong>
        <span className="trk__meta">{text} · {ratio.last} frente a {ratio.avg} de media de las 4 semanas anteriores</span>
      </div>
      <div className="trk__meter" role="img" aria-label={`Ratio ${fmtRatio(ratio.ratio)}. Banda recomendada de ${fmtRatio(LOAD_BAND.min)} a ${fmtRatio(LOAD_BAND.max)}`}>
        <span className="trk__meter-band" style={{ left: pos(LOAD_BAND.min), width: `calc(${pos(LOAD_BAND.max)} - ${pos(LOAD_BAND.min)})` }} />
        <span className="trk__meter-mark" style={{ left: pos(ratio.ratio) }} />
      </div>
      <div className="trk__meter-scale" aria-hidden="true">
        <span style={{ left: pos(LOAD_BAND.min) }}>{fmtRatio(LOAD_BAND.min)}</span>
        <span style={{ left: pos(LOAD_BAND.max) }}>{fmtRatio(LOAD_BAND.max)}</span>
        <span style={{ left: pos(LOAD_ALERT) }}>{fmtRatio(LOAD_ALERT)}</span>
      </div>
    </div>
  );
}
