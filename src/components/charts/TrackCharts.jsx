import { useEffect, useRef } from 'react';
import './TrackCharts.css';

/* Gráficos de la tarjeta Seguimiento (SVG propio, sin librerías). */

/* Forma de cada origen: se distinguen también sin color. */
export function OriginMark({ source, x = 6, y = 6 }) {
  if (source === 'test_day') return <rect x={x - 4} y={y - 4} width="8" height="8" rx="1" fill="var(--orange)" />;
  if (source === 'record') return <path d={`M${x} ${y - 5.5}L${x + 5} ${y}L${x} ${y + 5.5}L${x - 5} ${y}Z`} fill="var(--green)" />;
  if (source === 'test' || source === 'assessment' || source === 'checkin' || source === 'profile') return <circle cx={x} cy={y} r="3.5" fill="var(--white)" stroke="var(--accent)" strokeWidth="2" />;
  return <circle cx={x} cy={y} r="4.5" fill="var(--accent)" />;
}

/* Mini línea de 90×24; con un solo dato, un punto. */
export function MiniLine({ values }) {
  const W = 90, H = 24, P = 4;
  if (!values.length) return null;
  const lo = Math.min(...values), hi = Math.max(...values);
  const X = (i) => (values.length === 1 ? W - P : P + (i / (values.length - 1)) * (W - 2 * P));
  const Y = (v) => (hi === lo ? H / 2 : P + (1 - (v - lo) / (hi - lo)) * (H - 2 * P));
  return (
    <svg className="tkc__mini" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {values.length > 1 && <polyline points={values.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />}
      <circle cx={X(values.length - 1)} cy={Y(values[values.length - 1])} r="2.5" fill="var(--accent)" />
    </svg>
  );
}

/* Gráfico desplegado: un punto por dato con su valor encima y su fecha debajo.
   Si no caben, se desplaza de lado y se abre por lo más reciente.
   points: [{ id, value, label, day, source }] de más antiguo a más reciente. */
export function PointsChart({ points, ariaLabel }) {
  const ref = useRef(null);
  const STEP = 58, H = 130, T = 26, B = 24;
  useEffect(() => { if (ref.current) ref.current.scrollLeft = ref.current.scrollWidth; }, [points.length]);
  const vals = points.map(p => p.value);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const Y = (v) => (hi === lo ? (H + T - B) / 2 : T + (1 - (v - lo) / (hi - lo)) * (H - T - B - 8));
  // Con pocos puntos se reparten en columnas de 110 px como mucho.
  const n = points.length;
  return (
    <div className="tkc__scroll" ref={ref} role="img" aria-label={ariaLabel}>
      <div className="tkc__plot" style={{ height: H, minWidth: n * STEP, maxWidth: n * 130 }}>
        <svg className="tkc__line" viewBox={`0 0 ${n * 100} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <polyline points={points.map((p, i) => `${i * 100 + 50},${Y(p.value).toFixed(1)}`).join(' ')} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </svg>
        {points.map((p, i) => (
          <div key={p.id} className="tkc__col" style={{ left: `${(i / n) * 100}%`, width: `${100 / n}%` }}>
            <span className="tkc__val" style={{ top: Y(p.value) - 24 }}>{p.label}</span>
            <svg className="tkc__dot" width="12" height="12" style={{ top: Y(p.value) - 6 }}><OriginMark source={p.source} /></svg>
            <span className="tkc__day">{p.day}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
