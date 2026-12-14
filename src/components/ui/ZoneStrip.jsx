import { ZONE_STRIP_HEIGHT, formatDuration } from '../../utils/cardioZones';
import './ZoneStrip.css';

/* Franja de barras por zonas de un bloque de cardio (blockZoneSegments).
   Ancho de cada barra según su tiempo; alto y color según la zona (Z1 azul
   claro … Z5 rojo; las estaciones de fuerza de un mixto, gris bajo). Cada
   barra lleva su detalle en el title. */
export default function ZoneStrip({ segments, label = 'Intensidad por zonas', className = '' }) {
  if (!segments || segments.length === 0) return null;
  const total = segments.reduce((n, s) => n + s.seconds, 0);
  const zones = [...new Set(segments.map(s => s.zone).filter(Boolean))].sort();
  const summary = `${label}: ${zones.length ? zones.map(z => `Z${z}`).join(', ') : 'sin zonas'} · ${formatDuration(total)}`;
  return (
    <div className={`zstrip ${className}`} role="img" aria-label={summary} style={{ height: ZONE_STRIP_HEIGHT }}>
      {segments.map((s, i) => (
        <span
          key={i}
          className="zstrip__bar"
          style={{ flexGrow: s.seconds, background: s.color, height: `${Math.round(s.height * 100)}%` }}
          title={s.label}
        />
      ))}
    </div>
  );
}
