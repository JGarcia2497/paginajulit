import { lazy } from 'react';
import { Routes, Route, Navigate, NavLink } from 'react-router-dom';
import { Dumbbell, CalendarRange } from 'lucide-react';
import { confirmDiscardUnsaved } from '../utils/unsavedChanges';
import './TrainingSection.css';

const WorkoutManager = lazy(() => import('./WorkoutManager'));
const ProgramManager = lazy(() => import('./ProgramManager'));

const SUBTABS = [
  { id: 'sessions', label: 'Sesiones', Icon: Dumbbell },
  { id: 'programs', label: 'Programas', Icon: CalendarRange },
];

/* Entrenamientos: dos subpestañas con su propia ruta
   (/coach/workouts/sessions y /coach/workouts/programs). */
export default function TrainingSection() {
  return (
    <div className="training">
      <nav className="training__tabs" aria-label="Entrenamientos">
        {SUBTABS.map(({ id, label, Icon }) => (
          <NavLink
            key={id}
            to={`/coach/workouts/${id}`}
            className={({ isActive }) => `training__tab ${isActive ? 'training__tab--active' : ''}`}
            // Cambiar de subpestaña desmonta el constructor abierto: si tiene
            // cambios sin guardar, se pide confirmación antes.
            onClick={(e) => { if (!confirmDiscardUnsaved()) e.preventDefault(); }}
          >
            <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<Navigate to="/coach/workouts/sessions" replace />} />
        <Route path="sessions" element={<WorkoutManager />} />
        <Route path="programs" element={<ProgramManager />} />
        <Route path="*" element={<Navigate to="/coach/workouts/sessions" replace />} />
      </Routes>
    </div>
  );
}
