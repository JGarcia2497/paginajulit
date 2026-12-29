import { Users } from 'lucide-react';

/* Lo que cambia al asignar a un grupo en vez de a una persona. */
export default function TeamNote() {
  return (
    <p className="wa__team-note">
      <Users size={14} strokeWidth={2} aria-hidden="true" />
      Equipo: quien entre después también lo recibirá
    </p>
  );
}
