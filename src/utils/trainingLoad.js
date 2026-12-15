import { toDateKey } from './dateUtils';

/* Carga de entrenamiento (fase 10, parte 3).
   Carga de una sesión = RPE de la sesión × minutos reales (unidades
   arbitrarias, "UA"). Semana de lunes a domingo.
   Ratio = carga de la última semana completa / media de las 4 anteriores.
   Banda segura 0,8–1,3; por encima de 1,5 se avisa en Hoy. */

export const LOAD_BAND = { min: 0.8, max: 1.3 };
export const LOAD_ALERT = 1.5;
export const LOAD_BASE_WEEKS = 4;

const parse = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (key, n) => { const d = parse(key); d.setDate(d.getDate() + n); return toDateKey(d); };

/** Lunes (AAAA-MM-DD) de la semana que contiene la fecha. */
export function weekStartKey(key) {
  const d = parse(key);
  return addDays(key, -((d.getDay() + 6) % 7));
}

/** Carga de una sesión (RPE × minutos) o null si falta algún dato. */
export function sessionLoad(result) {
  const rpe = Number(result?.feedbackRpe);
  const min = Number(result?.durationMinutes);
  if (!(rpe > 0) || !(min > 0)) return null;
  return Math.round(rpe * min);
}

function resultDay(r) {
  const iso = r?.performedAt || r?.createdAt;
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : toDateKey(d);
}

/** Carga semanal de las últimas `weeks` semanas (la actual incluida).
 *  [{ weekKey, load, sessions }] de más antigua a más reciente. Solo cuentan
 *  las sesiones enviadas. */
export function weeklyLoad(results, todayKey, weeks = 12) {
  const thisWeek = weekStartKey(todayKey);
  const map = new Map();
  for (let i = weeks - 1; i >= 0; i--) map.set(addDays(thisWeek, -7 * i), { load: 0, sessions: 0 });
  (results || []).forEach(r => {
    if (r.status && r.status !== 'submitted') return;
    const load = sessionLoad(r);
    const day = resultDay(r);
    if (load === null || !day) return;
    const slot = map.get(weekStartKey(day));
    if (!slot) return;
    slot.load += load;
    slot.sessions += 1;
  });
  return [...map.entries()].map(([weekKey, v]) => ({ weekKey, ...v }));
}

/** Ratio de la última semana completa frente a la media de las 4 anteriores.
 *  null si no hay base (menos de 2 de esas 4 semanas con carga). */
export function loadRatio(results, todayKey) {
  const weeks = weeklyLoad(results, todayKey, LOAD_BASE_WEEKS + 2); // + la actual (incompleta)
  const done = weeks.slice(0, -1);
  const last = done[done.length - 1];
  const base = done.slice(0, -1);
  const withLoad = base.filter(w => w.load > 0);
  if (!last || withLoad.length < 2) return null;
  const avg = base.reduce((s, w) => s + w.load, 0) / base.length;
  if (avg <= 0) return null;
  const ratio = last.load / avg;
  return { ratio, last: last.load, avg: Math.round(avg), weekKey: last.weekKey };
}

export const ratioZone = (ratio) =>
  ratio > LOAD_ALERT ? 'alert' : ratio > LOAD_BAND.max ? 'high' : ratio < LOAD_BAND.min ? 'low' : 'ok';

export const fmtRatio = (ratio) => (ratio === null || ratio === undefined ? '—' : ratio.toFixed(2).replace('.', ','));
