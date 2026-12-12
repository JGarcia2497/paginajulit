import { assignmentState } from '../../utils/sessionStatus';
import { addDaysKey, clientFullName, startOfWeek } from './todayUtils';
import { toDateKey } from '../../utils/dateUtils';

// Planificación de las próximas semanas para la pantalla Hoy: seguimiento
// cliente × semana y "Sin sesiones por delante".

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
    clientId: a.clientId,
    clientName,
    status: a.status,
    assignmentId: a.id,
    cancelReason: a.cancelReason || '',
    programAssignmentId: a.programAssignmentId || null,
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

/**
 * Filas del seguimiento: una por cliente activo, con su programa en curso y
 * las sesiones de `weeks` semanas desde el lunes de esta semana.
 */
export function buildPlanning({ clients, assignments, programAssignments, programs, todayKey, weeks = 4 }) {
  const firstMonday = toDateKey(startOfWeek(new Date(`${todayKey}T12:00:00`)));
  const lastDay = addDaysKey(firstMonday, weeks * 7 - 1);
  const weekStarts = Array.from({ length: weeks }, (_, i) => addDaysKey(firstMonday, i * 7));
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDaysKey(firstMonday, i));

  const byClient = new Map();
  for (const a of assignments) {
    const date = (a.scheduledAt || '').split('T')[0];
    if (!date || date < firstMonday || date > lastDay) continue;
    const key = String(a.clientId);
    if (!byClient.has(key)) byClient.set(key, []);
    byClient.get(key).push(a);
  }

  const rows = clients.filter(isActiveClient).map(c => {
    const name = clientFullName(c);
    const sessions = (byClient.get(String(c.id)) || [])
      .map(a => assignmentToEvent(a, name, todayKey))
      .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'es'));
    const byDay = new Map();
    for (const s of sessions) {
      if (!byDay.has(s.date)) byDay.set(s.date, []);
      byDay.get(s.date).push(s);
    }
    const weekCells = weekStarts.map(ws => {
      const we = addDaysKey(ws, 6);
      const list = sessions.filter(s => s.date >= ws && s.date <= we);
      const active = list.filter(s => s.state !== 'cancelled');
      return {
        start: ws,
        end: we,
        sessions: list,
        done: active.filter(s => s.state === 'completed').length,
        total: active.length,
      };
    });
    return {
      client: c,
      name,
      program: currentProgram(c.id, programAssignments, programs, firstMonday, lastDay, todayKey),
      weeks: weekCells,
      byDay,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'es'));

  return { rows, weekStarts, days, firstMonday, lastDay };
}
