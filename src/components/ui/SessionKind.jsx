import { Dumbbell, HeartPulse, Zap } from 'lucide-react';
import { SESSION_KINDS } from '../../utils/blockTypes';
import './SessionKind.css';

const ICONS = { strength: Dumbbell, cardio: HeartPulse, mixed: Zap };

/* Tipo de sesión en la lista: solo un punto del color del tipo, junto al nombre
   (sin texto; el nombre sale al pasar el ratón). No suma altura. */
export function SessionKindTag({ kind, className = '' }) {
  const k = SESSION_KINDS[kind] || SESSION_KINDS.strength;
  return (
    <span
      className={`skind-tag ${className}`}
      style={{ background: k.color }}
      title={`Sesión de ${k.label.toLowerCase()}`}
      role="img"
      aria-label={`Sesión de ${k.label.toLowerCase()}`}
    />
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
