import { useState } from 'react';
import { SESSION_STATES } from '../../utils/sessionStatus';
import './charts.css';

/* Tira de casillas, una por semana. Verde = todo hecho, naranja = alguna
   perdida, índigo = programada, gris = sin sesiones. El detalle sale al
   pasar el ratón, enfocar o tocar. weeks: salida de activityWeeks(). */
const COLORS = {
  done: SESSION_STATES.completed.color,
  missed: SESSION_STATES.missed.color,
  scheduled: SESSION_STATES.scheduled.color,
  none: 'var(--gray-200)',
};
const LABELS = { done: 'todo hecho', missed: 'alguna perdida', scheduled: 'programada', none: 'sin sesiones' };

const fmt = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d)).replace('.', '');
};

function detail(w) {
  const parts = [];
  if (w.done) parts.push(`${w.done} hecha${w.done === 1 ? '' : 's'}`);
  if (w.missed) parts.push(`${w.missed} perdida${w.missed === 1 ? '' : 's'}`);
  if (w.scheduled) parts.push(`${w.scheduled} programada${w.scheduled === 1 ? '' : 's'}`);
  return `Semana del ${fmt(w.weekKey)}: ${parts.length ? parts.join(', ') : LABELS.none}`;
}

export default function ActivityStrip({ weeks, ariaLabel = 'Actividad por semanas' }) {
  const [active, setActive] = useState(null);
  const shown = active !== null ? weeks[active] : weeks.find(w => w.current);
  return (
    <div className="chx">
      <p className="chx__readout" aria-live="polite"><span className="chx__readout-label">{shown ? detail(shown) : ''}</span></p>
      <ul className="chx__strip" aria-label={ariaLabel}>
        {weeks.map((w, i) => (
          <li key={w.weekKey}>
            <button
              type="button"
              className={`chx__cell ${w.current ? 'chx__cell--current' : ''}`}
              style={{ background: COLORS[w.status] }}
              aria-label={detail(w)}
              title={detail(w)}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onClick={() => setActive(i)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
