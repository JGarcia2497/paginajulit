import { createPortal } from 'react-dom';
import WorkoutBuilderView from '../WorkoutBuilderView';

/* El constructor sobre la copia de una sesión (la de un equipo o la de una
   persona): no toca la plantilla de la librería.
     session  { name, description, blocks, ... }
     title    qué se está editando ("Editar sesión · 1ª Nacional")
     onSave   guarda la copia; si falla, el constructor enseña el error */
export default function SessionCopyEditor({ session, title, onSave, onClose }) {
  return createPortal(
    <WorkoutBuilderView editingWorkout={session} copyTitle={title} onSaveCopy={onSave} onClose={onClose} />,
    document.body,
  );
}
