import { lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import './TrainingSection.css';

const WorkoutManager = lazy(() => import('./WorkoutManager'));
const CycleManager = lazy(() => import('./CycleManager'));
const ProgramManager = lazy(() => import('./ProgramManager'));

/* Entrenamientos: tres subpestañas con su propia ruta
   (/coach/workouts/sessions, /cycles y /programs); el constructor de cada una es
   una ruta suya: .../new y .../<id>/edit (hooks/useBuilderRoute.js). Las pestañas van
   dentro de la cabecera azul de cada una (TrainingTabs). */
export default function TrainingSection() {
  return (
    <div className="training">
      <Routes>
        <Route index element={<Navigate to="/coach/workouts/sessions" replace />} />
        <Route path="sessions/*" element={<WorkoutManager />} />
        <Route path="cycles/*" element={<CycleManager />} />
        <Route path="programs/*" element={<ProgramManager />} />
        <Route path="*" element={<Navigate to="/coach/workouts/sessions" replace />} />
      </Routes>
    </div>
  );
}
