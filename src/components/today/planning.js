import { assignmentState } from '../../utils/sessionStatus';
import { sessionKind } from '../../utils/blockTypes';
import { addDaysKey, clientFullName } from './todayUtils';

// Planificación de los próximos 28 días para la pantalla Hoy: seguimiento
// día a día por cliente, "Hoy entrenan" y "Sin sesiones por delante".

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
 * sus sesiones de los `count` días desde hoy (hoy incluido). Primero los
 * que no tienen nada programado en esos días; luego por nombre.
 */
export function buildPlanning({ clients, assignments, programAssignments, programs, todayKey, count = 28 }) {
  const firstDay = todayKey;
  const lastDay = addDaysKey(firstDay, count - 1);
  const days = Array.from({ length: count }, (_, i) => addDaysKey(firstDay, i));

  const byClient = new Map();
  for (const a of assignments) {
    const date = (a.scheduledAt || '').split('T')[0];
    if (!date || date < firstDay || date > lastDay) continue;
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
    return {
      client: c,
      name,
      program: currentProgram(c.id, programAssignments, programs, firstDay, lastDay, todayKey),
      byDay,
      // Sesiones que cuentan (las canceladas no).
      total: sessions.filter(s => s.state !== 'cancelled').length,
    };
  }).sort((a, b) => (a.total > 0) - (b.total > 0) || a.name.localeCompare(b.name, 'es'));

  return { rows, days, firstDay, lastDay };
}
