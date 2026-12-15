/* Paquetes de sesiones y calendario de un programa (fase 9).

   - `programSessionPlan`: de un programa y una fecha de inicio saca las
     sesiones que toca crear, ordenadas por fecha.
   - `planCycleOccurrences`: para un cliente, qué aparición de cada ciclo
     toca en cada sesión (cada repetición usa la siguiente). */

export const WEEKDAYS = [
  { offset: 0, short: 'L', label: 'lunes' },
  { offset: 1, short: 'M', label: 'martes' },
  { offset: 2, short: 'X', label: 'miércoles' },
  { offset: 3, short: 'J', label: 'jueves' },
  { offset: 4, short: 'V', label: 'viernes' },
  { offset: 5, short: 'S', label: 'sábado' },
  { offset: 6, short: 'D', label: 'domingo' },
];

const pad = (n) => String(n).padStart(2, '0');
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseKey = (key) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(key || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};

/** Lunes de la semana de una fecha 'AAAA-MM-DD'. */
export function mondayOf(key) {
  const d = parseKey(key);
  if (!d) return null;
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return keyOf(d);
}

/**
 * Sesiones del programa con su fecha. La semana 1 empieza el lunes de la
 * semana de `startDate`; los días anteriores a la fecha de inicio se saltan.
 */
export function programSessionPlan(program, startDate) {
  const monday = mondayOf(startDate);
  if (!monday) return [];
  const base = parseKey(monday);
  const plan = [];
  for (const week of program?.weeks || []) {
    for (const day of week.days || []) {
      if (day.restDay || !day.workoutId) continue;
      const d = new Date(base);
      d.setDate(base.getDate() + (Number(week.weekNumber) - 1) * 7 + Number(day.dayOffset));
      const date = keyOf(d);
      if (date < startDate) continue;
      plan.push({ date, weekNumber: Number(week.weekNumber), dayOffset: Number(day.dayOffset), workoutId: String(day.workoutId) });
    }
  }
  return plan.sort((a, b) => a.date.localeCompare(b.date) || a.workoutId.localeCompare(b.workoutId));
}

/**
 * plan: salida de programSessionPlan. workoutsById: Map id → sesión.
 * usesByCycle: { cycleId: veces que el cliente ya tiene ese ciclo }.
 * Devuelve { occurrences: [ {blockId: índice0} por entrada del plan ],
 * lastByCycle: { cycleId: última aparición usada (índice0) } }.
 */
export function planCycleOccurrences(plan, workoutsById, usesByCycle = {}) {
  const counters = { ...usesByCycle };
  const lastByCycle = {};
  const occurrences = plan.map(entry => {
    const out = {};
    const w = workoutsById.get(String(entry.workoutId));
    (w?.blocks || []).filter(b => b.type === 'cycle' && b.cycleId).forEach(b => {
      const id = String(b.cycleId);
      const n = counters[id] || 0;
      out[b.id] = n;
      lastByCycle[id] = n;
      counters[id] = n + 1;
    });
    return out;
  });
  return { occurrences, lastByCycle };
}
