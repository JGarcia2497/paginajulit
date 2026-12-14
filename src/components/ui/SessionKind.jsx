import { Dumbbell, HeartPulse, Zap } from 'lucide-react';
import { SESSION_KINDS } from '../../utils/blockTypes';
import './SessionKind.css';

const ICONS = { strength: Dumbbell, cardio: HeartPulse, mixed: Zap };

/* Tipo de sesión en la lista: texto gris pequeño con el punto de su color,
   sin borde ni fondo, en la misma línea que el nombre (no suma altura). */
export function SessionKindTag({ kind, className = '' }) {
  const k = SESSION_KINDS[kind] || SESSION_KINDS.strength;
  return (
    <span className={`skind-tag ${className}`} title={`Sesión de ${k.label.toLowerCase()}`}>
      <span className="skind-tag__dot" style={{ background: k.color }} aria-hidden="true" />
      {k.label}
    </span>
  );
}

/* Icono pequeño del tipo de sesión (Fuerza, Cardio, Mixto; calculado con
   sessionKind()) para los chips de los calendarios. En ningún otro sitio se
   enseña el tipo como etiqueta: solo es opción del filtro de la lista de
   sesiones. */
export function SessionKindIcon({ kind, size = 12, className = '' }) {
  const k = SESSION_KINDS[kind] || SESSION_KINDS.strength;
  const Icon = ICONS[k.id];
  return <Icon size={size} strokeWidth={2} className={`skind-icon ${className}`} aria-label={k.label} role="img" />;
}
