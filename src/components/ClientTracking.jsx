import { useEffect, useMemo, useState } from 'react';
import { storage } from '../services/storage';
import Chart from './ui/Chart';
import { WELLNESS_ITEMS, wellnessSeries, fmtScore, lowWellness } from '../utils/wellness';
import { addDaysKey, parseKey } from './today/todayUtils';
import { checkinSummary } from '../utils/checkins';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dayMonth = (key) => { const d = parseKey(key); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
import './ClientTracking.css';

/* Pestaña "Seguimiento" de la ficha del cliente: bienestar de las últimas 8
   semanas (y, más adelante, carga semanal). */
export default function ClientTracking({ clientId }) {
  const [state, setState] = useState('loading');
  const [checkins, setCheckins] = useState([]);

  useEffect(() => {
    let alive = true;
    storage.getClientCheckins(clientId)
      .then(list => { if (alive) { setCheckins(list); setState('ready'); } })
      .catch(err => { console.error(err); if (alive) setState('error'); });
    return () => { alive = false; };
  }, [clientId]);

  const series = useMemo(() => wellnessSeries(checkins).slice(-8), [checkins]);
  const low = useMemo(() => lowWellness(checkins), [checkins]);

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
            lines={[{ id: 'score', label: 'Bienestar', color: 'var(--accent)', values: series.map(s => Math.round(s.score * 10) / 10), dots: true }]}
            tooltipTitle={(i) => `Semana del ${dayMonth(addDaysKey(series[i].weekKey, -6))}`}
            tooltipExtra={(i) => WELLNESS_ITEMS.map(it => `${it.label}: ${series[i].wellness?.[it.key] ?? '—'}`)}
            ariaLabel="Bienestar semanal de las últimas 8 semanas, de 1 a 5"
          />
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
