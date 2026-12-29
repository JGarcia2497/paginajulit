import { assignmentState } from '../../utils/sessionStatus';
import { sessionKind } from '../../utils/blockTypes';
import { addDaysKey } from './todayUtils';

// Ayudas de planificación compartidas por Hoy y el calendario.

/** Clientes activos (las fichas no tienen baja; se respeta si algún día la
 *  llevan: status 'inactive' o archived). */
export const isActiveClient = (c) => c && c.status !== 'inactive' && c.status !== 'archived' && !c.archived;

/** Asignación de workout_assignments en forma de evento de calendario, para
 *  el menú de la sesión (useSessionActions). */
export function assignmentToEvent(a, clientName, todayKey) {
  const date = (a.scheduledAt || '').split('T')[0];
  return {
    id: `wa-${a.id}`,
    type: 'workout',
    date,
    title: a.plannedSnapshot?.name || 'Sesión',
    kind: sessionKind(a.plannedSnapshot?.blocks, a.plannedSnapshot?.kindOverride),
    clientId: a.clientId,
    clientName,
    status: a.status,
    assignmentId: a.id,
    cancelReason: a.cancelReason || '',
    programAssignmentId: a.programAssignmentId || null,
    teamAssignmentId: a.teamAssignmentId || null,
    teamSessionId: a.teamSessionId || null,
    teamGroupId: a.teamGroupId || null,
    teamChanged: a.teamChanged || null,
    teamDate: a.teamDate || null,
    state: assignmentState(a, todayKey),
  };
}

/** Inicio y fin (AAAA-MM-DD) de un programa asignado. */
export function programRange(pa, programs) {
  const start = (pa.startDate || pa.scheduledAt || '').split('T')[0];
  if (!start) return null;
  if (pa.endDate) return { start, end: pa.endDate.split('T')[0] };
  const weeks = Number(pa.plannedSnapshot?.durationWeeks)
    || Number(programs.find(p => String(p.id) === String(pa.programId))?.durationWeeks)
    || 1;
  return { start, end: addDaysKey(start, weeks * 7 - 1) };
}

/** Programa en curso del cliente en [from, to] (el que cubre hoy, si hay). */
export function currentProgram(clientId, programAssignments, programs, from, to, todayKey) {
  const candidates = programAssignments
    .filter(pa => String(pa.clientId) === String(clientId) && pa.status !== 'cancelled')
    .map(pa => {
      const range = programRange(pa, programs);
      if (!range || range.end < from || range.start > to) return null;
      const name = pa.plannedSnapshot?.name || programs.find(p => String(p.id) === String(pa.programId))?.name || 'Programa';
      return { id: pa.id, name, ...range };
    })
    .filter(Boolean)
    .sort((a, b) => a.start.localeCompare(b.start));
  return candidates.find(c => c.start <= todayKey && c.end >= todayKey) || candidates[0] || null;
}
