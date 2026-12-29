/* Semanas de un programa para la ventana "Ver": de la plantilla (Entrenamientos)
   o de lo asignado a un cliente (la copia de cada sesión, en su día real). */
import { mondayOf } from './programSessions';

const dayMs = 86400000;
const utc = (key) => Date.parse(`${key}T00:00:00Z`);
const keyOf = (a) => String(a?.scheduledAt || '').slice(0, 10);

/** Semana del programa (1, 2…) en la que cae un día. */
export function programWeekOf(startDate, dayKey) {
  const monday = mondayOf(startDate);
  if (!monday || !dayKey) return null;
  return Math.floor((utc(dayKey) - utc(monday)) / (7 * dayMs)) + 1;
}

function weekInfo(week, number) {
  const name = week?.name && week.name !== `Semana ${number}` ? week.name : '';
  return { number, label: String(week?.phase || name || '').trim(), note: String(week?.objectives || '').trim() };
}

/** Semanas de la plantilla: [{ number, label, note, days: [{ key, dow, workoutId }] }]. */
export function templateWeeks(program) {
  return (program?.weeks || []).map((w, i) => {
    const number = Number(w.weekNumber) || i + 1;
    const days = (w.days || []).filter(d => !d.restDay && d.workoutId)
      .sort((a, b) => a.dayOffset - b.dayOffset)
      .map((d, j) => ({ key: `${d.dayOffset}-${j}`, dow: Number(d.dayOffset), workoutId: String(d.workoutId) }));
    return { ...weekInfo(w, number), days };
  });
}

/** Semanas de un programa asignado, a partir de sus sesiones. */
export function assignedWeeks(program, startDate, sessions) {
  const dated = (sessions || []).filter(s => keyOf(s)).sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
  const weekOf = (s) => Math.max(1, programWeekOf(startDate, keyOf(s)) || 1);
  const count = Math.max(Number(program?.durationWeeks) || (program?.weeks || []).length || 1, ...dated.map(weekOf));
  return Array.from({ length: count }, (_, i) => {
    const number = i + 1;
    const template = (program?.weeks || []).find(w => Number(w.weekNumber) === number);
    const days = dated.filter(s => weekOf(s) === number)
      .map(s => ({ key: String(s.id), dow: (new Date(utc(keyOf(s))).getUTCDay() + 6) % 7, date: keyOf(s), session: s }));
    return { ...weekInfo(template, number), days };
  });
}

/** Días distintos de entreno en la semana más completa. */
export const daysPerWeek = (weeks) => Math.max(0, ...weeks.map(w => new Set(w.days.map(d => d.dow)).size));

/** Semana en la que se abre: la actual si está asignado; si no ha empezado, la
 *  1; si ya acabó, la última. `current` es null si hoy no cae dentro. */
export function openingWeek(startDate, todayKey, count) {
  if (!startDate) return { open: 1, current: null };
  const w = programWeekOf(startDate, todayKey);
  if (w === null || w < 1) return { open: 1, current: null };
  return w > count ? { open: count, current: null } : { open: w, current: w };
}
