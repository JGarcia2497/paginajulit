import { useState } from 'react';
import { useWidth } from './useWidth';
import './charts.css';

/* Gráfica de barras reutilizable (SVG propio, sin librerías).
   - data: [{ label, value, tooltip? }]; la última barra es la "actual" y va
     en --accent; las demás en --accent-light.
   - El valor se ve al pasar el ratón, al enfocar con teclado o al tocar la
     barra, en la línea de lectura de arriba (así se lee también en móvil).
   - formatValue(v) da el texto del valor; ariaLabel describe la gráfica. */
export default function BarChart({ data, formatValue = (v) => String(v), ariaLabel, height = 150, labelEvery = 3 }) {
  const [active, setActive] = useState(null);
  const [ref, W] = useWidth();
  const H = height, PAD_B = 18, PAD_T = 6;
  const max = Math.max(1, ...data.map(d => d.value));
  const slot = W / data.length;
  const bw = Math.max(4, Math.min(34, slot - 6));
  const shown = active !== null ? data[active] : data[data.length - 1];

  return (
    <div className="chx" ref={ref}>
      <p className="chx__readout" aria-live="polite">
        <span className="chx__readout-label">{shown?.tooltip || shown?.label}</span>
        <strong>{shown ? formatValue(shown.value) : ''}</strong>
      </p>
      <svg className="chx__svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} style={{ height }}>
        <line x1="0" x2={W} y1={H - PAD_B} y2={H - PAD_B} className="chx__axis" />
        {data.map((d, i) => {
          const h = d.value > 0 ? Math.max(2, ((H - PAD_B - PAD_T) * d.value) / max) : 0;
          const x = i * slot + (slot - bw) / 2;
          const last = i === data.length - 1;
          return (
            <g
              key={d.label + i}
              tabIndex={0}
              role="img"
              aria-label={`${d.tooltip || d.label}: ${formatValue(d.value)}`}
              className="chx__bar-g"
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onClick={() => setActive(i)}
            >
              <rect x={i * slot} y="0" width={slot} height={H - PAD_B} fill="transparent" />
              <rect x={x} y={H - PAD_B - h} width={bw} height={h} rx="2" fill={last ? 'var(--accent)' : 'var(--accent-light)'} />
              {i % labelEvery === (data.length - 1) % labelEvery && (
                <text x={i * slot + slot / 2} y={H - 4} textAnchor="middle" className="chx__tick">{d.label}</text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
