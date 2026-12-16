import { useState } from 'react';
import { useWidth } from './useWidth';
import './charts.css';

/* Gráfica de línea reutilizable (SVG propio, sin librerías).
   - points: [{ date: 'AAAA-MM-DD', value, tooltip? }] de más antiguo a más
     reciente. marks (opcional): puntos sueltos del mismo tipo que se pintan
     como rombos (p. ej. las Marcas 1RM registradas a mano).
   - El valor se lee al pasar el ratón, enfocar o tocar un punto. */
const dayMs = 86400000;
const parse = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };

export default function LineChart({ points, marks = [], formatValue = (v) => String(v), formatDate = (k) => k, ariaLabel, height = 150, unit = '' }) {
  const [active, setActive] = useState(null);
  const [ref, W] = useWidth();
  const H = height, PAD_L = 4, PAD_R = 8, PAD_T = 10, PAD_B = 18;
  const all = [...points, ...marks];
  if (!all.length) return null;
  const xs = all.map(p => parse(p.date));
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const vals = all.map(p => p.value);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const X = (k) => PAD_L + (x1 === x0 ? (W - PAD_L - PAD_R) / 2 : ((parse(k) - x0) / (x1 - x0)) * (W - PAD_L - PAD_R));
  const Y = (v) => PAD_T + (1 - (v - lo) / (hi - lo)) * (H - PAD_T - PAD_B);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.date).toFixed(1)},${Y(p.value).toFixed(1)}`).join(' ');
  const items = [...points.map((p, i) => ({ ...p, kind: 'p', key: `p${i}` })), ...marks.map((p, i) => ({ ...p, kind: 'm', key: `m${i}` }))];
  const shown = active !== null ? items[active] : points.length ? { ...points[points.length - 1] } : items[0];
  const span = Math.max(1, Math.round((x1 - x0) / dayMs));

  return (
    <div className="chx" ref={ref}>
      <p className="chx__readout" aria-live="polite">
        <span className="chx__readout-label">{shown?.tooltip || (shown ? formatDate(shown.date) : '')}</span>
        <strong>{shown ? `${formatValue(shown.value)}${unit ? ` ${unit}` : ''}` : ''}</strong>
      </p>
      <svg className="chx__svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} style={{ height }}>
        <line x1="0" x2={W} y1={H - PAD_B} y2={H - PAD_B} className="chx__axis" />
        {points.length > 1 && <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />}
        {items.map((p, i) => (
          <g
            key={p.key}
            tabIndex={0}
            role="img"
            aria-label={`${formatDate(p.date)}: ${formatValue(p.value)}${unit ? ` ${unit}` : ''}`}
            className="chx__bar-g"
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            onClick={() => setActive(i)}
          >
            <circle cx={X(p.date)} cy={Y(p.value)} r="11" fill="transparent" />
            {p.kind === 'p'
              ? <circle cx={X(p.date)} cy={Y(p.value)} r="3.5" fill="var(--white)" stroke="var(--accent)" strokeWidth="2" />
              : <rect x={X(p.date) - 3.5} y={Y(p.value) - 3.5} width="7" height="7" transform={`rotate(45 ${X(p.date)} ${Y(p.value)})`} fill="var(--orange)" />}
          </g>
        ))}
        <text x={PAD_L} y={H - 4} className="chx__tick">{formatDate(new Date(x0).toISOString().slice(0, 10))}</text>
        {span > 0 && <text x={W - PAD_R} y={H - 4} textAnchor="end" className="chx__tick">{formatDate(new Date(x1).toISOString().slice(0, 10))}</text>}
      </svg>
    </div>
  );
}
