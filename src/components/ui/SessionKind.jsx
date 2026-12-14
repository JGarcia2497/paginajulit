import { Dumbbell, HeartPulse, Zap } from 'lucide-react';
import { SESSION_KINDS } from '../../utils/blockTypes';
import './SessionKind.css';

const ICONS = { strength: Dumbbell, cardio: HeartPulse, mixed: Zap };

/* Tipo de sesión (Fuerza, Cardio o Mixto, calculado con sessionKind()):
   chip pequeño blanco con el punto de su color, junto al nombre. */
export function SessionKindChip({ kind, className = '' }) {
  const k = SESSION_KINDS[kind] || SESSION_KINDS.strength;
  return (
    <span className={`skind ${className}`} title={`Sesión de ${k.label.toLowerCase()}`}>
      <span className="skind__dot" style={{ background: k.color }} aria-hidden="true" />
      {k.label}
    </span>
  );
}

/* Icono pequeño del tipo de sesión (chips del calendario). */
export function SessionKindIcon({ kind, size = 12, className = '' }) {
  const k = SESSION_KINDS[kind] || SESSION_KINDS.strength;
  const Icon = ICONS[k.id];
  return <Icon size={size} strokeWidth={2} className={`skind-icon ${className}`} aria-label={k.label} role="img" />;
}
