import { toDateKey } from './dateUtils.js';
import { weekStartKey } from './trainingLoad.js';

/* Analítica de cargas (fase 10, parte 5). Funciones puras: la misma fórmula
   en la ficha del cliente, en la vista del equipo y en el CSV.

   - 1RM estimado de una serie: Epley, `kg × (1 + r / 30)`, con r = repeticiones
     posibles = hechas + RIR. Solo hasta 12 posibles (más allá Epley no es
     fiable). Sin RIR se usan las hechas y la serie se marca "menos fiable".
   - % 1RM de una serie: kg / 1RM de referencia, que es la Marca del cliente
     (fase 9) o, si no hay, el mejor 1RM estimado de las 6 semanas anteriores.
   - Serie efectiva: RIR ≤ 3 (sin RIR no se sabe: no cuenta).
   - Zonas de intensidad (repeticiones): <70, 70–80, 80–90 y >90 %. */

export const MAX_POSSIBLE_REPS = 12;
export const EFFECTIVE_RIR = 3;
export const REF_WEEKS = 6;
export const RECORD_REPS = [1, 3, 5, 8, 10];
export const PERIODS = [
  { value: '4', label: '4 semanas' },
  { value: '8', label: '8 semanas' },
  { value: '12', label: '12 semanas' },
  { value: '26', label: '26 semanas' },
  { value: 'all', label: 'Todo' }
];
export const ZONES = [
  { id: 'z1', label: '< 70 %', max: 70 },
  { id: 'z2', label: '70–80 %', max: 80 },
  { id: 'z3', label: '80–90 %', max: 90 },
  { id: 'z4', label: '> 90 %', max: Infinity }
];

const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const round1 = (v) => Math.round(v * 10) / 10;

export const epley = (load, reps) => (reps <= 1 ? load : load * (1 + reps / 30));

/** 1RM estimado de una serie o null si no se puede ({ e1rm, reliable }). */
export function setEstimate({ load, reps, rir }) {
  if (!(load > 0) || !(reps > 0)) return null;
  const known = rir !== null && rir !== undefined;
  const possible = reps + (known ? Math.max(0, rir) : 0);
  if (possible > MAX_POSSIBLE_REPS) return null;
  return { e1rm: epley(load, possible), reliable: known };
}

export const zoneOf = (pct) => ZONES.find(z => pct < z.max) || ZONES[ZONES.length - 1];

function resultDate(r) {
  const iso = r?.performedAt || r?.createdAt;
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : toDateKey(d);
}

const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);

/** Ejercicios con series válidas (kg y repeticiones) en los resultados:
 *  [{ exerciseId, name, sessions }] */
export function exercisesWithData(results) {
  const map = new Map();
  (results || []).forEach(r => {
    if (r.status && r.status !== 'submitted') return;
    const seen = new Set();
    (r.loggedBlocks || []).forEach(b => (b.exercises || []).forEach(ex => {
      const has = (ex.sets || []).some(s => num(s.loadLogged) > 0 && num(s.repsLogged) > 0);
      if (!has || !ex.exerciseId) return;
      const id = String(ex.exerciseId);
      const cur = map.get(id) || { exerciseId: id, name: ex.exerciseName || '', sessions: 0 };
      if (!seen.has(id)) { cur.sessions += 1; seen.add(id); }
      if (!cur.name && ex.exerciseName) cur.name = ex.exerciseName;
      map.set(id, cur);
    }));
  });
  return [...map.values()];
}

/** Sesiones de un ejercicio, de la más antigua a la más reciente, con todas
 *  las cifras. `markOneRm` = Marca vigente (kg) o null. */
export function buildSessions(results, exerciseId, { markOneRm = null } = {}) {
  const id = String(exerciseId);
  const raw = [];
  (results || []).forEach(r => {
    if (r.status && r.status !== 'submitted') return;
    const date = resultDate(r);
    if (!date) return;
    const sets = [];
    (r.loggedBlocks || []).forEach(b => (b.exercises || []).forEach(ex => {
      if (String(ex.exerciseId) !== id) return;
      (ex.sets || []).forEach(s => {
        const load = num(s.loadLogged), reps = num(s.repsLogged);
        if (!(load > 0) || !(reps > 0)) return;
        const rir = num(s.rirLogged);
        sets.push({ load, reps, rir: rir === null ? null : Math.max(0, rir) });
      });
    }));
    if (sets.length) raw.push({ resultId: r.id, date, sets });
  });
  raw.sort((a, b) => a.date.localeCompare(b.date) || String(a.resultId).localeCompare(String(b.resultId)));

  const out = [];
  raw.forEach(sess => {
    const est = sess.sets.map(setEstimate);
    let best = null;
    est.forEach(e => { if (e && (!best || e.e1rm > best.e1rm || (e.e1rm === best.e1rm && e.reliable))) best = e; });
    // Referencia para el % 1RM: la Marca o el mejor estimado de las 6 semanas previas.
    let ref = markOneRm > 0 ? markOneRm : null;
    if (ref === null) {
      const prev = out.filter(p => p.e1rm !== null && daysBetween(p.date, sess.date) <= REF_WEEKS * 7 && p.date < sess.date);
      if (prev.length) ref = Math.max(...prev.map(p => p.e1rm));
    }
    const zones = { z1: 0, z2: 0, z3: 0, z4: 0 };
    let pctSum = 0, pctN = 0, rirSum = 0, rirN = 0, effective = 0, reps = 0, tonnage = 0, loadSum = 0, maxLoad = 0;
    sess.sets.forEach(s => {
      reps += s.reps; tonnage += s.load * s.reps; loadSum += s.load; maxLoad = Math.max(maxLoad, s.load);
      if (s.rir !== null) { rirSum += s.rir; rirN += 1; if (s.rir <= EFFECTIVE_RIR) effective += 1; }
      if (ref) {
        const pct = (s.load / ref) * 100;
        pctSum += pct; pctN += 1;
        zones[zoneOf(pct).id] += s.reps;
      }
    });
    out.push({
      resultId: sess.resultId,
      date: sess.date,
      sets: sess.sets.length,
      effectiveSets: effective,
      reps,
      tonnage: Math.round(tonnage),
      meanLoad: round1(loadSum / sess.sets.length),
      maxLoad,
      e1rm: best ? round1(best.e1rm) : null,
      e1rmReliable: best ? best.reliable : false,
      meanPct: pctN ? round1(pctSum / pctN) : null,
      meanRir: rirN ? round1(rirSum / rirN) : null,
      pctSum, pctN, rirSum, rirN,
      refOneRm: ref ? round1(ref) : null,
      zones,
      setList: sess.sets
    });
  });
  return out;
}

/** Sesiones dentro de las últimas `weeks` semanas (null / 'all' = todas). */
export function inPeriod(sessions, weeks, todayKey) {
  const w = weeks === null || weeks === undefined || weeks === 'all' ? null : Number(weeks);
  if (!w) return sessions;
  const d = new Date(`${todayKey}T12:00:00`);
  d.setDate(d.getDate() - w * 7);
  const from = toDateKey(d);
  return sessions.filter(s => s.date >= from);
}

/** Resumen por semana (lunes a domingo), de la más antigua a la más reciente. */
export function weeklySummary(sessions) {
  const map = new Map();
  sessions.forEach(s => {
    const key = weekStartKey(s.date);
    const w = map.get(key) || { weekKey: key, sessions: 0, sets: 0, effectiveSets: 0, reps: 0, tonnage: 0, loadSum: 0, maxLoad: 0, pctSum: 0, pctN: 0, rirSum: 0, rirN: 0, zones: { z1: 0, z2: 0, z3: 0, z4: 0 } };
    w.sessions += 1; w.sets += s.sets; w.effectiveSets += s.effectiveSets; w.reps += s.reps; w.tonnage += s.tonnage;
    w.loadSum += s.meanLoad * s.sets; w.maxLoad = Math.max(w.maxLoad, s.maxLoad);
    w.pctSum += s.pctSum; w.pctN += s.pctN; w.rirSum += s.rirSum; w.rirN += s.rirN;
    Object.keys(w.zones).forEach(z => { w.zones[z] += s.zones[z]; });
    map.set(key, w);
  });
  return [...map.values()].sort((a, b) => a.weekKey.localeCompare(b.weekKey)).map(w => ({
    weekKey: w.weekKey, sessions: w.sessions, sets: w.sets, effectiveSets: w.effectiveSets, reps: w.reps, tonnage: w.tonnage,
    meanLoad: round1(w.loadSum / w.sets), maxLoad: w.maxLoad,
    meanPct: w.pctN ? round1(w.pctSum / w.pctN) : null,
    meanRir: w.rirN ? round1(w.rirSum / w.rirN) : null,
    zones: w.zones
  }));
}

/** Récord por número de repeticiones: la mayor carga con al menos n reps. */
export function recordsByReps(sessions, counts = RECORD_REPS) {
  return counts.map(n => {
    let best = null;
    sessions.forEach(s => s.setList.forEach(set => {
      if (set.reps >= n && (!best || set.load > best.load)) best = { load: set.load, reps: set.reps, date: s.date };
    }));
    return { target: n, load: best ? best.load : null, reps: best ? best.reps : null, date: best ? best.date : null };
  });
}

/** Las cuatro cifras de arriba. `todayKey` para saber cuál es la última
 *  semana completa. */
export function summaryNumbers(sessions, todayKey) {
  const withE = sessions.filter(s => s.e1rm !== null);
  const last = withE[withE.length - 1] || null;
  const first = withE[0] || null;
  const weekly = weeklySummary(sessions);
  const thisWeek = weekStartKey(todayKey);
  const lastDone = [...weekly].reverse().find(w => w.weekKey < thisWeek) || null;
  const pctN = sessions.reduce((a, s) => a + s.pctN, 0);
  const rirN = sessions.reduce((a, s) => a + s.rirN, 0);
  return {
    e1rm: last ? last.e1rm : null,
    e1rmReliable: last ? last.e1rmReliable : false,
    e1rmChange: last && first && last !== first ? round1(last.e1rm - first.e1rm) : null,
    lastWeekTonnage: lastDone ? lastDone.tonnage : null,
    meanPct: pctN ? round1(sessions.reduce((a, s) => a + s.pctSum, 0) / pctN) : null,
    meanRir: rirN ? round1(sessions.reduce((a, s) => a + s.rirSum, 0) / rirN) : null
  };
}

/** Mejor 1RM estimado de las sesiones (para proponerlo como Marca). */
export function bestEstimate(sessions) {
  let best = null;
  sessions.forEach(s => { if (s.e1rm !== null && (!best || s.e1rm > best.e1rm)) best = { e1rm: s.e1rm, date: s.date, reliable: s.e1rmReliable }; });
  return best;
}

const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  const t = String(v).replace('.', ',');
  return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** CSV de las sesiones (separador ";", decimales con coma: abre bien en Excel en español). */
export function sessionsToCsv(sessions, exerciseName = '') {
  const head = ['Ejercicio', 'Fecha', 'Series', 'Series efectivas', 'Repeticiones', 'Tonelaje (kg)', 'Carga media (kg)', 'Carga máxima (kg)', '1RM estimado (kg)', '% 1RM medio', 'RIR medio', '< 70 %', '70–80 %', '80–90 %', '> 90 %'];
  const rows = sessions.map(s => [exerciseName, s.date, s.sets, s.effectiveSets, s.reps, s.tonnage, s.meanLoad, s.maxLoad, s.e1rm, s.meanPct, s.meanRir, s.zones.z1, s.zones.z2, s.zones.z3, s.zones.z4]);
  return [head, ...rows].map(r => r.map(csvCell).join(';')).join('\n');
}

/** Fila de un deportista en la vista del equipo (parte 6): 1RM actual, cambio
 *  en 4 semanas, tonelaje semanal medio y RIR medio (últimas 12 semanas),
 *  última sesión y el mejor 1RM de cada una de las 12 semanas (miniatura). */
export function teamRow(sessions, todayKey, weeks = 12) {
  const d4 = new Date(`${todayKey}T12:00:00`); d4.setDate(d4.getDate() - 28);
  const from4 = toDateKey(d4);
  const recent = inPeriod(sessions, String(weeks), todayKey);
  const withE = sessions.filter(s => s.e1rm !== null);
  const cur = withE[withE.length - 1] || null;
  const win = withE.filter(s => s.date >= from4);
  const change = cur && win.length >= 2 && win[win.length - 1] === cur ? round1(cur.e1rm - win[0].e1rm) : null;
  const weekly = weeklySummary(recent);
  const rirN = recent.reduce((a, s) => a + s.rirN, 0);
  const thisWeek = weekStartKey(todayKey);
  const spark = [];
  for (let i = weeks - 1; i >= 0; i -= 1) {
    const d = new Date(`${thisWeek}T12:00:00`); d.setDate(d.getDate() - 7 * i);
    const key = toDateKey(d);
    const vals = withE.filter(s => weekStartKey(s.date) === key).map(s => s.e1rm);
    spark.push(vals.length ? Math.max(...vals) : null);
  }
  return {
    e1rm: cur ? cur.e1rm : null,
    e1rmReliable: cur ? cur.e1rmReliable : false,
    change,
    meanTonnage: weekly.length ? Math.round(weekly.reduce((a, w) => a + w.tonnage, 0) / weekly.length) : null,
    meanRir: rirN ? round1(recent.reduce((a, s) => a + s.rirSum, 0) / rirN) : null,
    lastDate: sessions.length ? sessions[sessions.length - 1].date : null,
    spark
  };
}
