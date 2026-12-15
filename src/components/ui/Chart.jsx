import { useEffect, useRef, useState } from 'react';
import './Chart.css';

/* Gráfica SVG propia (sin librerías) para bienestar, carga y progreso.
   - Eje X por categorías (semanas, sesiones): `labels`.
   - `bars`: [{ id, label, color, values }]. Con `stacked` se apilan.
   - `lines`: [{ id, label, color, values, axis: 'left' | 'right', dots,
     dashed, onlyDots }]. Los huecos (null) cortan la línea.
   - Valor al pasar el ratón o tocar: sale una etiqueta con todas las series de
     esa categoría (`tooltipTitle(i)` pone el título).
   - Se redibuja al ancho real de su contenedor, así se lee bien en el móvil.
   Los colores son variables de index.css (se pasan como 'var(--accent)'). */

const MARGIN = { top: 10, bottom: 26 };

function niceMax(v) {
  if (!(v > 0)) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

function ticksFor(min, max, count = 4) {
  const out = [];
  for (let i = 0; i <= count; i += 1) out.push(min + ((max - min) * i) / count);
  return out;
}

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => setWidth(Math.round(el.getBoundingClientRect().width));
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    window.addEventListener('resize', update);
    return () => { ro?.disconnect(); window.removeEventListener('resize', update); };
  }, []);
  return [ref, width];
}

const fmtDefault = (v) => (v === null || v === undefined ? '—' : String(Math.round(v * 10) / 10).replace('.', ','));

export default function Chart({
  labels = [], bars = [], lines = [], stacked = false,
  leftDomain, rightDomain, formatLeft = fmtDefault, formatRight = fmtDefault,
  formatValue, tooltipTitle, tooltipExtra, height = 200, ariaLabel, emptyText = 'Sin datos todavía.', labelEvery,
}) {
  const [wrapRef, width] = useWidth();
  const [hover, setHover] = useState(null);
  const n = labels.length;
  const hasRight = lines.some(l => l.axis === 'right');

  const leftVals = [
    ...(stacked
      ? labels.map((_, i) => bars.reduce((a, b) => a + (Number(b.values[i]) || 0), 0))
      : bars.flatMap(b => b.values.map(v => Number(v) || 0))),
    ...lines.filter(l => l.axis !== 'right').flatMap(l => l.values.filter(v => v !== null && v !== undefined)),
  ];
  const rightVals = lines.filter(l => l.axis === 'right').flatMap(l => l.values.filter(v => v !== null && v !== undefined));
  const hasData = n > 0 && (leftVals.some(v => v > 0) || rightVals.length > 0);

  const lMin = leftDomain?.[0] ?? 0;
  const lMax = leftDomain?.[1] ?? niceMax(Math.max(...leftVals, 0));
  const rMin = rightDomain?.[0] ?? 0;
  const rMax = rightDomain?.[1] ?? niceMax(Math.max(...rightVals, 0));

  const left = 40;
  const right = hasRight ? 40 : 10;
  const W = Math.max(width, 200);
  const innerW = W - left - right;
  const innerH = height - MARGIN.top - MARGIN.bottom;
  const bw = n > 0 ? innerW / n : innerW;
  const xAt = (i) => left + (i + 0.5) * bw;
  const yL = (v) => MARGIN.top + innerH - ((v - lMin) / ((lMax - lMin) || 1)) * innerH;
  const yR = (v) => MARGIN.top + innerH - ((v - rMin) / ((rMax - rMin) || 1)) * innerH;
  const every = labelEvery || Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 56))));

  if (!hasData) return <p className="chart__empty">{emptyText}</p>;

  const barW = Math.max(3, Math.min(34, bw * 0.62 / (stacked ? 1 : Math.max(1, bars.length))));

  const move = (e) => {
    const rect = wrapRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const i = Math.min(n - 1, Math.max(0, Math.floor((x - left) / bw)));
    setHover(i);
  };

  const linePath = (l) => {
    const y = l.axis === 'right' ? yR : yL;
    let d = '';
    let pen = false;
    l.values.forEach((v, i) => {
      if (v === null || v === undefined) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${xAt(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };

  const tipLeft = hover === null ? 0 : Math.min(Math.max(xAt(hover), 90), W - 90);
  const fv = formatValue || ((s, v) => (s.axis === 'right' ? formatRight(v) : formatLeft(v)));

  return (
    <div className="chart">
      <div className="chart__wrap" ref={wrapRef} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
        <svg width={W} height={height} role="img" aria-label={ariaLabel}>
          {ticksFor(lMin, lMax).map((t, k) => (
            <g key={k}>
              <line x1={left} x2={W - right} y1={yL(t)} y2={yL(t)} className="chart__grid" />
              <text x={left - 6} y={yL(t) + 4} textAnchor="end" className="chart__tick">{formatLeft(t)}</text>
            </g>
          ))}
          {hasRight && ticksFor(rMin, rMax).map((t, k) => (
            <text key={k} x={W - right + 6} y={yR(t) + 4} className="chart__tick">{formatRight(t)}</text>
          ))}

          {hover !== null && <rect x={left + hover * bw} y={MARGIN.top} width={bw} height={innerH} className="chart__hover" />}

          {labels.map((lb, i) => (i % every === 0 || i === n - 1) && (
            <text key={i} x={xAt(i)} y={height - 8} textAnchor="middle" className="chart__tick">{lb}</text>
          ))}

          {bars.map((b, bi) => b.values.map((v, i) => {
            const val = Number(v) || 0;
            if (val <= 0) return null;
            let base = 0;
            if (stacked) for (let k = 0; k < bi; k += 1) base += Number(bars[k].values[i]) || 0;
            const x = stacked ? xAt(i) - barW / 2 : xAt(i) - (barW * bars.length) / 2 + bi * barW;
            const y1 = yL(base + val);
            const y0 = yL(base);
            return <rect key={`${b.id}-${i}`} x={x} y={y1} width={barW} height={Math.max(0, y0 - y1)} rx={2} style={{ fill: b.color }} />;
          }))}

          {lines.map(l => (
            <g key={l.id} style={{ color: l.color }}>
              {!l.onlyDots && <path d={linePath(l)} fill="none" strokeWidth={2} strokeDasharray={l.dashed ? '5 4' : undefined} style={{ stroke: l.color }} strokeLinejoin="round" strokeLinecap="round" />}
              {(l.dots || l.onlyDots) && l.values.map((v, i) => (v === null || v === undefined ? null : (
                <circle key={i} cx={xAt(i)} cy={(l.axis === 'right' ? yR : yL)(v)} r={l.onlyDots ? 4 : 3} style={{ fill: l.color }} />
              )))}
            </g>
          ))}
        </svg>

        {hover !== null && (
          <div className="chart__tip" style={{ left: tipLeft }} role="status">
            <strong>{tooltipTitle ? tooltipTitle(hover) : labels[hover]}</strong>
            {[...bars, ...lines].map(s => {
              const v = s.values[hover];
              if (v === null || v === undefined) return null;
              return (
                <span key={s.id} className="chart__tip-row">
                  <span className="chart__dot" style={{ background: s.color }} />
                  {s.label}: {fv(s, v)}
                </span>
              );
            })}
            {tooltipExtra && tooltipExtra(hover).map((t, k) => <span key={k} className="chart__tip-extra">{t}</span>)}
          </div>
        )}
      </div>

      <ul className="chart__legend">
        {[...bars, ...lines].map(s => (
          <li key={s.id}><span className="chart__dot" style={{ background: s.color }} />{s.label}</li>
        ))}
      </ul>
    </div>
  );
}
