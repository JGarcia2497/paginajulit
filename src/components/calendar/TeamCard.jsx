import { Users } from 'lucide-react';
import { SESSION_STATES } from '../../utils/sessionStatus';

/* Una asignación de equipo en el calendario: icono, nombre del grupo, sesión y
   "hechas/total", con la barrita lateral. size: ver CardsView. */
export default function TeamCard({ ev, size = 'full', onOpen, dragProps = null }) {
  const count = `${ev.done}/${ev.total}`;
  return (
    <button type="button" className={`tcv__card tcv__card--team tcv__card--${ev.state} tcv__card--${size}`}
      style={{ '--state-color': SESSION_STATES[ev.state]?.color }}
      onClick={(e) => onOpen(ev, e.currentTarget.getBoundingClientRect())}
      title={`${ev.teamName} · ${ev.title} · ${count} hechas${dragProps ? ' · Arrastra a otro día para mover la de todo el equipo' : ''}`}
      aria-label={`Equipo ${ev.teamName}: ${ev.title}. ${ev.done} de ${ev.total} hechas. Ver el equipo`}
      aria-haspopup="dialog" {...(dragProps || {})}>
      <span className="tcv__card-top">
        <Users size={size === 'small' ? 10 : 13} strokeWidth={2.25} className="tcv__team-icon" aria-hidden="true" />
        <span className="tcv__card-name">{ev.teamName}</span>
        {size !== 'full' && <span className="tcv__card-rpe">{count}</span>}
      </span>
      {size !== 'small' && <span className="tcv__card-title">{ev.title}{size === 'full' ? ` · ${count} hechas` : ''}</span>}
    </button>
  );
}
