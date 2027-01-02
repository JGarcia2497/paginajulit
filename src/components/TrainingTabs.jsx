import { NavLink } from 'react-router-dom';
import { Dumbbell, CalendarRange, Repeat } from 'lucide-react';

const SUBTABS = [
  { id: 'sessions', label: 'Sesiones', Icon: Dumbbell },
  { id: 'cycles', label: 'Ciclos', Icon: Repeat },
  { id: 'programs', label: 'Programas', Icon: CalendarRange },
];

/* Subpestañas de Entrenamientos (Sesiones / Ciclos / Programas), pensadas para ir
   dentro de la cabecera azul (PageHeader). Rutas absolutas: viven dentro de
   /coach/workouts/*. */
export default function TrainingTabs() {
  return (
    <nav className="ph__tabs" aria-label="Entrenamientos">
      {SUBTABS.map(({ id, label, Icon }) => (
        <NavLink
          key={id}
          to={`/coach/workouts/${id}`}
          className={({ isActive }) => `ph__tab ${isActive ? 'ph__tab--active' : ''}`}
        >
          <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
