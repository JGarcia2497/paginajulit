import { useState } from 'react';
import { Plus } from 'lucide-react';
import { toDateKey } from '../utils/dateUtils';
import PageHeader from './ui/PageHeader';
import TeamCalendar from './calendar/TeamCalendar';
import WorkoutAssignmentModal from './WorkoutAssignmentModal';
import './Agenda.css';

/* Agenda (/coach/schedule): el mismo calendario que Hoy (TeamCalendar), a
   todo el alto de la pantalla y con el filtro de cliente como desplegable.
   Vista y rango recordados aparte de los de Hoy. */
export default function GlobalCalendar() {
  const [assignOpen, setAssignOpen] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  return (
    <div className="view-container agenda">
      <PageHeader
        title="Agenda"
        className="agenda__header"
        actions={(
          <button type="button" className="ph__btn" onClick={() => setAssignOpen(true)}>
            <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
            Asignar sesión
          </button>
        )}
      />

      <TeamCalendar
        storageKey="julit.agenda.calendario"
        defaults={{ view: 'cards', range: '7d' }}
        clientFilter="select"
        syncMissed
        fill
        reloadToken={reloadToken}
      />

      {assignOpen && (
        <WorkoutAssignmentModal
          initialDate={toDateKey(new Date())}
          clientId={null}
          onClose={() => setAssignOpen(false)}
          onSave={() => { setAssignOpen(false); setReloadToken(n => n + 1); }}
        />
      )}
    </div>
  );
}
