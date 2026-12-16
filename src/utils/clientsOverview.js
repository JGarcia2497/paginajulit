import { toDateKey } from './dateUtils';
import { assignmentState } from './sessionStatus';

/* Resumen por cliente para la pantalla Clientes (tarjetas y lista): próxima
   sesión, programa actual y adherencia de los últimos 30 días. Se calcula con
   las asignaciones de toda la organización pedidas de una vez (una sola
   consulta), no una consulta por cliente. */

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return toDateKey(d);
}

/** "Hoy", "Mañana" o "Jue 17". */
export function nextSessionLabel(key, todayKey = toDateKey(new Date())) {
  if (!key) return 'Nada programado';
  if (key === todayKey) return 'Hoy';
  if (key === addDays(todayKey, 1)) return 'Mañana';
  const d = parseKey(key);
  return `${DIAS[d.getDay()]} ${d.getDate()}`;
}

const dayOf = (a) => String(a?.scheduledAt || '').split('T')[0];

/**
 * Devuelve { [clientId]: { nextDate, nextName, program, done, total, pct } }
 *   - nextDate/nextName: la sesión programada más cercana (hoy o después)
 *   - program: nombre del programa activo (el de inicio más reciente)
 *   - done/total/pct: sesiones completadas y exigibles (completadas + perdidas)
 *     de los últimos 30 días; las canceladas no cuentan. pct es null sin datos.
 */
export function buildClientsOverview({ assignments = [], programAssignments = [], programs = [] }, todayKey = toDateKey(new Date())) {
  const from = addDays(todayKey, -30);
  const out = {};
  const get = (id) => (out[id] ||= { nextDate: null, nextName: '', program: '', done: 0, total: 0, pct: null });

  for (const a of assignments) {
    if (!a?.clientId) continue;
    const day = dayOf(a);
    if (!day) continue;
    const st = assignmentState(a, todayKey);
    const row = get(String(a.clientId));
    if (day >= todayKey && st === 'scheduled') {
      if (!row.nextDate || day < row.nextDate) {
        row.nextDate = day;
        row.nextName = a.plannedSnapshot?.name || a.workoutName || '';
      }
    } else if ((day >= from && day < todayKey) || (day === todayKey && st === 'completed')) {
      if (st === 'completed') { row.done++; row.total++; }
      else if (st === 'missed') row.total++;
    }
  }

  const byStart = [...programAssignments]
    .filter(p => p.status === 'active' && p.clientId)
    .sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')));
  for (const p of byStart) {
    const row = get(String(p.clientId));
    if (row.program) continue;
    row.program = programs.find(x => String(x.id) === String(p.programId))?.name || 'Programa';
  }

  for (const row of Object.values(out)) {
    row.pct = row.total > 0 ? Math.round((row.done / row.total) * 100) : null;
  }
  return out;
}
