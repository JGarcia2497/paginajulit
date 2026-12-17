import { useCallback, useEffect, useState } from 'react';
import { storage } from '../services/storage';
import { formatDayKey } from '../utils/dateUtils';
import { mondayOf } from '../utils/programSessions';
import ProgramCancelModal from './ProgramCancelModal';
import './ProgramManager.css';
import './WorkoutList.css';

/* Pestaña "Programas" de la ficha de un cliente: sus programas asignados, con
   su progreso, y el botón para cancelar los que siguen activos. */
const STATUS = { active: 'Activo', completed: 'Completado', cancelled: 'Cancelado' };

export function endKey(startDate, weeks) {
  const monday = mondayOf(startDate);
  if (!monday) return null;
  const [y, m, d] = monday.split('-').map(Number);
  const end = new Date(y, m - 1, d + Number(weeks || 1) * 7 - 1);
  return `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
}

export default function ClientPrograms({ client }) {
  const [rows, setRows] = useState(null);
  const [programs, setPrograms] = useState([]);
  const [cancelling, setCancelling] = useState(null);

  const load = useCallback(async () => {
    try {
      const [pas, progs] = await Promise.all([storage.getProgramAssignments(client.id), storage.getPrograms()]);
      setPrograms(progs);
      setRows([...pas].sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || ''))));
    } catch (err) {
      console.error(err);
      setRows([]);
    }
  }, [client.id]);

  useEffect(() => { load(); }, [load]);

  if (rows === null) return <p className="pm__track-empty" role="status">Cargando programas…</p>;
  if (rows.length === 0) return <p className="pm__track-empty">Este cliente no tiene programas asignados.</p>;

  return (
    <>
      <ul className="pm__track-list" aria-label="Programas del cliente">
        {rows.map(a => {
          const prog = programs.find(p => String(p.id) === String(a.programId));
          const pct = Number(a.progressPercentage) || 0;
          const end = a.endDate || endKey(a.startDate, prog?.durationWeeks);
          return (
            <li key={a.id} className="pm__track-row pm__track-row--client">
              <span className="pm__track-who">{prog?.name || 'Programa eliminado'}</span>
              <span className="pm__track-dates">{a.startDate ? formatDayKey(a.startDate) : '—'} → {end ? formatDayKey(end) : '—'}</span>
              <span className="pm__track-bar" title={`${pct} %`}>
                <span className="pm__progress-bar-wrap"><span className="pm__progress-bar-fill" style={{ width: `${pct}%` }} /></span>
                <span className="pm__track-pct">{pct} %</span>
              </span>
              {a.status === 'active'
                ? <button type="button" className="wl__btn" onClick={() => setCancelling({ programName: prog?.name || 'Programa', assignments: [a] })}>Cancelar</button>
                : <span className="pm__track-done">{STATUS[a.status] || a.status}</span>}
            </li>
          );
        })}
      </ul>
      {cancelling && (
        <ProgramCancelModal
          programName={cancelling.programName}
          assignments={cancelling.assignments}
          clients={[client]}
          onClose={() => setCancelling(null)}
          onDone={load}
        />
      )}
    </>
  );
}
