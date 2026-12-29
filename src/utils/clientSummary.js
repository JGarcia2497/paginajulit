import { toDateKey } from './dateUtils';
import { weekStartKey } from './trainingLoad';
import { mondayOf } from './programSessions';
import { testSeries } from './periodicTests';
import { sessionState } from './sessionStatus';

/* Cifras de la pestaña Resumen de la ficha (9c · parte 4). Funciones puras,
   sin acceso a datos: reciben los eventos del calendario del cliente
   ({ type, date, title, status, state, rpe }), sus resultados, pruebas...
   y devuelven lo que se pinta. */

const parse = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (key, n) => { const d = parse(key); d.setDate(d.getDate() + n); return toDateKey(d); };

const isWorkout = (e) => e.type === 'workout' || e.type === 'free_session';

/** Sesiones de un cliente (asignadas y libres) como eventos { type, date, title,
 *  state }, con los mismos estados que el calendario. */
export function clientSessionEvents(assignments, results, todayKey) {
  const planned = (assignments || []).filter(a => a.scheduledAt).map(a => {
    const date = String(a.scheduledAt).slice(0, 10);
    return { type: 'workout', date, title: a.plannedSnapshot?.name || 'Sesión', state: sessionState({ status: a.status, date, type: 'workout' }, todayKey) };
  });
  const free = (results || []).filter(r => !r.assignmentId && !r.workoutAssignmentId && (r.performedAt || r.createdAt))
    .map(r => ({ type: 'free_session', title: r.freeSessionTitle || 'Sesión libre', date: toDateKey(new Date(r.performedAt || r.createdAt)), state: sessionState({ status: r.status, type: 'free_session' }) }));
  return [...planned, ...free].filter(e => e.state);
}

/** Adherencia de los últimos 30 días: hechas / (hechas + perdidas). Las
 *  canceladas no cuentan. null si no hay ninguna sesión exigible. */
export function adherence30(events, todayKey) {
  const from = addDays(todayKey, -30);
  let done = 0, total = 0;
  (events || []).filter(isWorkout).forEach(e => {
    if (e.date < from || e.date > todayKey) return;
    if (e.state === 'completed') { done++; total++; } else if (e.state === 'missed') total++;
  });
  return total ? { done, total, pct: Math.round((done / total) * 100) } : null;
}

/** Próxima sesión programada (hoy o después) o null. */
export function nextSession(events, todayKey) {
  return (events || [])
    .filter(e => isWorkout(e) && e.state === 'scheduled' && e.date >= todayKey)
    .sort((a, b) => a.date.localeCompare(b.date))[0] || null;
}

/** RPE medio de las últimas 5 sesiones hechas con RPE, o null. */
export function meanRpe(events, n = 5) {
  const rpes = (events || [])
    .filter(e => isWorkout(e) && e.state === 'completed' && Number(e.rpe) > 0)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, n)
    .map(e => Number(e.rpe));
  if (!rpes.length) return null;
  return { value: Math.round((rpes.reduce((s, v) => s + v, 0) / rpes.length) * 10) / 10, count: rpes.length };
}

/** Tonelaje (kg × repeticiones de todas las series válidas) de las últimas
 *  `weeks` semanas, de lunes a domingo. [{ weekKey, tonnage }] */
export function tonnageWeeks(results, todayKey, weeks = 12) {
  const thisWeek = weekStartKey(todayKey);
  const map = new Map();
  for (let i = weeks - 1; i >= 0; i--) map.set(addDays(thisWeek, -7 * i), 0);
  (results || []).forEach(r => {
    if (r.status && r.status !== 'submitted') return;
    const iso = r.performedAt || r.createdAt;
    const d = iso ? new Date(iso) : null;
    if (!d || Number.isNaN(d.getTime())) return;
    const key = weekStartKey(toDateKey(d));
    if (!map.has(key)) return;
    let t = 0;
    (r.loggedBlocks || []).forEach(b => (b.exercises || []).forEach(ex => (ex.sets || []).forEach(s => {
      const load = Number(s.loadLogged), reps = Number(s.repsLogged);
      if (load > 0 && reps > 0) t += load * reps;
    })));
    map.set(key, map.get(key) + t);
  });
  return [...map.entries()].map(([weekKey, tonnage]) => ({ weekKey, tonnage: Math.round(tonnage) }));
}

/** 16 semanas: las 12 anteriores, la actual y las 3 siguientes.
 *  Estado: 'missed' (alguna perdida), 'scheduled' (queda alguna programada),
 *  'done' (todo hecho) o 'none' (sin sesiones). Las canceladas no cuentan. */
export function activityWeeks(events, todayKey, back = 12, ahead = 4) {
  const thisWeek = weekStartKey(todayKey);
  const slots = [];
  for (let i = -back; i < ahead; i++) {
    slots.push({ weekKey: addDays(thisWeek, 7 * i), done: 0, missed: 0, scheduled: 0, current: i === 0 });
  }
  const byKey = new Map(slots.map(s => [s.weekKey, s]));
  (events || []).filter(isWorkout).forEach(e => {
    const slot = byKey.get(weekStartKey(e.date));
    if (!slot) return;
    if (e.state === 'completed') slot.done++;
    else if (e.state === 'missed') slot.missed++;
    else if (e.state === 'scheduled') slot.scheduled++;
  });
  return slots.map(s => ({
    ...s,
    status: s.missed ? 'missed' : s.scheduled ? 'scheduled' : s.done ? 'done' : 'none',
  }));
}

/** Programa activo y su avance: { name, week, weeks, pct } o null. */
export function currentProgram(programAssignments, programs, todayKey) {
  const active = (programAssignments || [])
    .filter(p => p.status === 'active' && p.startDate)
    .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)))[0];
  if (!active) return null;
  const prog = (programs || []).find(p => String(p.id) === String(active.programId));
  const weeks = Number(prog?.durationWeeks) || 0;
  const monday = mondayOf(active.startDate);
  const diff = monday ? Math.floor((parse(todayKey) - parse(monday)) / (7 * 86400000)) : 0;
  const week = Math.max(1, weeks ? Math.min(weeks, diff + 1) : diff + 1);
  return { name: prog?.name || 'Programa', week, weeks, pct: Number(active.progressPercentage) || 0 };
}

/** Últimos tests numéricos: por cada test con al menos un resultado, el actual,
 *  el anterior y el cambio. `better` = mejora / empeora / igual / null (sin
 *  anterior o test neutro). Ordenados por fecha del último resultado. */
export function lastTests(definitions, results, limit = 6) {
  const rows = [];
  (definitions || []).forEach(def => {
    const { points, lower } = testSeries(def, results);
    if (!points.length) return;
    const cur = points[points.length - 1];
    const prev = points.length > 1 ? points[points.length - 2] : null;
    let change = null, better = null;
    if (prev) {
      change = Math.round((cur.value - prev.value) * 100) / 100;
      const neutral = def.comparisonDirection === 'neutral';
      if (change === 0 || neutral) better = neutral && change !== 0 ? null : 'igual';
      else better = (lower ? change < 0 : change > 0) ? 'mejora' : 'empeora';
    }
    rows.push({ id: def.id, name: def.name, unit: cur.unit, current: cur.value, previous: prev?.value ?? null, change, better, date: cur.date });
  });
  return rows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

/** Racha de semanas (lunes a domingo, completas) seguidas con adherencia del
 *  80 % o más (hechas / (hechas + perdidas)). Una semana sin sesiones exigibles
 *  ni suma ni corta; la racha termina en la primera semana por debajo. */
export function adherenceStreak(events, todayKey, { weeks = 26, threshold = 0.8 } = {}) {
  const thisWeek = weekStartKey(todayKey);
  const slots = new Map();
  for (let i = 1; i <= weeks; i++) slots.set(addDays(thisWeek, -7 * i), { done: 0, missed: 0 });
  (events || []).filter(isWorkout).forEach(e => {
    const slot = slots.get(weekStartKey(e.date));
    if (!slot) return;
    if (e.state === 'completed') slot.done++; else if (e.state === 'missed') slot.missed++;
  });
  let streak = 0;
  for (const slot of slots.values()) {
    const total = slot.done + slot.missed;
    if (total === 0) continue;
    if (slot.done / total >= threshold) streak++; else break;
  }
  return streak;
}

/** 1RM estimado por semana de un ejercicio (el mejor de la semana), para las
 *  últimas `weeks` semanas: [{ weekKey, value | null }]. `sessions` sale de buildSessions. */
export function weeklyE1rm(sessions, todayKey, weeks = 12) {
  const thisWeek = weekStartKey(todayKey);
  const map = new Map();
  for (let i = weeks - 1; i >= 0; i--) map.set(addDays(thisWeek, -7 * i), null);
  (sessions || []).forEach(s => {
    if (s.e1rm === null || s.e1rm === undefined) return;
    const key = weekStartKey(s.date);
    if (!map.has(key)) return;
    map.set(key, Math.max(map.get(key) ?? 0, s.e1rm));
  });
  return [...map.entries()].map(([weekKey, value]) => ({ weekKey, value }));
}

/** Marcas (1RM) con fecha dentro de las últimas `weeks` semanas, de la más
 *  reciente a la más antigua: la mejor de cada ejercicio en ese periodo. */
export function recentRecords(marks, todayKey, weeks = 8) {
  const from = addDays(todayKey, -weeks * 7);
  const best = new Map();
  (marks || []).forEach(m => {
    const date = String(m.date || '').slice(0, 10);
    if (!date || date < from || date > todayKey || !(Number(m.value) > 0)) return;
    const id = String(m.exerciseId);
    const cur = best.get(id);
    if (!cur || Number(m.value) > cur.value) best.set(id, { exerciseId: id, name: m.exerciseName || '', value: Number(m.value), date });
  });
  return [...best.values()].sort((a, b) => b.date.localeCompare(a.date) || b.value - a.value);
}
