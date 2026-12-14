/* Ciclos reutilizables (fase 9).

   Un ciclo es una tabla: filas = ejercicios, columnas = apariciones. Una
   aparición es una sesión concreta del ciclo: "S2-A" = semana 2, sesión A.
   Apariciones = semanas × sesiones por semana (se numeran por orden:
   S1-A, S1-B, S1-C, S2-A...).

   {
     id, name, description, objective, tags: { groupIds, subgroupIds, clientIds },
     weeks, perWeek, trackLoads,
     rows: [{ id, exerciseId, loadType: 'kg' | 'pct' | 'rir',
              cells: { '<semana>-<sesión 0..>': { sets, reps, load, effort: 'rir'|'rpe', effortValue } } }]
   }

   Tipo de carga de cada ejercicio:
   - kg: kg fijos (`load` = kg).
   - pct: % del 1RM (`load` = %). Los kg se calculan con las Marcas del
     deportista; sin 1RM se enseña el % y un aviso.
   - rir: sin kg; el deportista elige la carga que le deja en ese RIR y
     apunta los kg que usó.
   Todo son funciones puras: nada de Firestore. */
import { kgFromPercent, oneRmOf } from './marks.js';

export const LOAD_TYPES = [
  { value: 'kg', label: 'kg fijos' },
  { value: 'pct', label: '% del 1RM' },
  { value: 'rir', label: 'Por RIR' }
];
export const MAX_WEEKS = 16;
export const MAX_PER_WEEK = 7;
export const MAX_ROWS = 30;

export const sessionLetter = (i) => String.fromCharCode(65 + Number(i));
export const cellKey = (week, session) => `${week}-${session}`;
export const occurrenceLabel = (week, session) => `S${week}-${sessionLetter(session)}`;
/* "Semana 2 · sesión A": lo que ve el deportista junto al nombre del bloque. */
export const occurrenceText = (week, session) => `Semana ${week} · sesión ${sessionLetter(session)}`;

const clampInt = (v, min, max, fallback) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

export function emptyCycle() {
  return {
    name: '', description: '', objective: '',
    tags: { groupIds: [], subgroupIds: [], clientIds: [] },
    weeks: 4, perWeek: 3, trackLoads: false,
    rows: []
  };
}

/* Rellena lo que falte en un ciclo leído de Firestore (o recién creado). */
export function normalizeCycle(c) {
  const base = emptyCycle();
  const t = c?.tags || {};
  return {
    ...base,
    ...(c || {}),
    name: c?.name || '',
    description: c?.description || '',
    objective: c?.objective || '',
    tags: { groupIds: (t.groupIds || []).map(String), subgroupIds: (t.subgroupIds || []).map(String), clientIds: (t.clientIds || []).map(String) },
    weeks: clampInt(c?.weeks, 1, MAX_WEEKS, 4),
    perWeek: clampInt(c?.perWeek, 1, MAX_PER_WEEK, 3),
    trackLoads: !!c?.trackLoads,
    rows: (c?.rows || []).map(r => ({
      id: r.id,
      exerciseId: String(r.exerciseId),
      loadType: LOAD_TYPES.some(l => l.value === r.loadType) ? r.loadType : 'kg',
      cells: { ...(r.cells || {}) }
    }))
  };
}

/* Lista de apariciones del ciclo, en orden: [{ index, week, session, key, label }] */
export function occurrences(cycle) {
  const out = [];
  for (let w = 1; w <= cycle.weeks; w += 1) {
    for (let s = 0; s < cycle.perWeek; s += 1) {
      out.push({ index: out.length, week: w, session: s, key: cellKey(w, s), label: occurrenceLabel(w, s) });
    }
  }
  return out;
}

export const totalOccurrences = (cycle) => cycle.weeks * cycle.perWeek;

/* Aparición número `index` (0 = la primera) o null si se pasa del final. */
export function occurrenceAt(cycle, index) {
  return occurrences(cycle)[index] || null;
}

const hasVal = (v) => v !== null && v !== undefined && v !== '';
const numOf = (v) => (hasVal(v) && Number.isFinite(Number(v)) ? Number(v) : null);
const fmtNum = (n) => String(n).replace('.', ',');

/* Texto de una casilla: "3×8 · 60 kg · RIR 2". Sin carga en los de RIR. */
export function cellText(row, cell) {
  if (!cell) return '';
  const sets = numOf(cell.sets);
  const reps = hasVal(cell.reps) ? String(cell.reps).trim() : '';
  const parts = [];
  if (sets || reps) parts.push(`${sets || '–'}×${reps || '–'}`);
  const load = numOf(cell.load);
  if (row.loadType === 'kg' && load !== null) parts.push(`${fmtNum(load)} kg`);
  if (row.loadType === 'pct' && load !== null) parts.push(`${fmtNum(load)} %`);
  if (hasVal(cell.effortValue)) parts.push(`${cell.effort === 'rpe' ? 'RPE' : 'RIR'} ${fmtNum(cell.effortValue)}`);
  return parts.join(' · ');
}

/* Valores concretos de una casilla para un deportista.
   oneRm: su 1RM (kg) de ese ejercicio o null.
   → { sets, reps, kg, percent, effort, effortValue, missingOneRm } */
export function resolveCell(row, cell, oneRm = null) {
  const load = numOf(cell?.load);
  let kg = null;
  let percent = null;
  let missingOneRm = false;
  if (row.loadType === 'kg') kg = load;
  if (row.loadType === 'pct' && load !== null) {
    percent = load;
    kg = kgFromPercent(load, oneRm);
    missingOneRm = kg === null;
  }
  return {
    sets: numOf(cell?.sets),
    reps: hasVal(cell?.reps) ? String(cell.reps).trim() : '',
    kg,
    percent,
    effort: cell?.effort === 'rpe' ? 'rpe' : 'rir',
    effortValue: hasVal(cell?.effortValue) ? cell.effortValue : null,
    missingOneRm
  };
}

/* Texto de una casilla con los kg reales de un deportista ("3×5 · 82,5 kg · RIR 2");
   si le falta el 1RM sale el % ("3×5 · 75 %"). */
export function resolvedCellText(row, cell, oneRm) {
  if (!cell) return '';
  const r = resolveCell(row, cell, oneRm);
  const parts = [];
  if (r.sets || r.reps) parts.push(`${r.sets || '–'}×${r.reps || '–'}`);
  if (r.kg !== null) parts.push(`${fmtNum(r.kg)} kg`);
  else if (r.percent !== null) parts.push(`${fmtNum(r.percent)} %`);
  if (r.effortValue !== null) parts.push(`${r.effort === 'rpe' ? 'RPE' : 'RIR'} ${fmtNum(r.effortValue)}`);
  return parts.join(' · ');
}

/* Filas en % del 1RM sin Marca del deportista (y con algún % puesto):
   [{ row, exerciseId }]. Para el contador "N ejercicios sin Marca". */
export function rowsMissingMark(cycle, markMap) {
  return cycle.rows.filter(r =>
    r.loadType === 'pct' &&
    Object.values(r.cells).some(c => numOf(c?.load) !== null) &&
    oneRmOf(markMap, r.exerciseId) === null
  );
}

/* Ejercicios de un bloque de sesión para la aparición `index` del ciclo.
   Es lo que se guarda en la copia asignada (plannedSnapshot): los valores
   concretos, con los kg ya calculados si la carga es % del 1RM.
   exerciseNameById: Map id → nombre. → { exercises, missing: [exerciseId] } */
export function appearanceExercises(cycle, index, { markMap = null, exerciseNameById = new Map(), newId = () => `c-${Math.random().toString(36).slice(2, 10)}` } = {}) {
  const occ = occurrenceAt(cycle, index);
  const missing = [];
  if (!occ) return { exercises: [], missing, occurrence: null };
  const exercises = [];
  cycle.rows.forEach((row, i) => {
    const cell = row.cells[occ.key];
    if (!cell || (!hasVal(cell.sets) && !hasVal(cell.reps) && !hasVal(cell.load) && !hasVal(cell.effortValue))) return;
    const oneRm = oneRmOf(markMap, row.exerciseId);
    const r = resolveCell(row, cell, oneRm);
    if (r.missingOneRm) missing.push(row.exerciseId);
    const effortText = r.effortValue !== null ? `${r.effort === 'rpe' ? 'RPE' : 'RIR'} ${fmtNum(r.effortValue)}` : '';
    let instructions = '';
    if (row.loadType === 'rir') instructions = `Elige la carga que te deje en ${effortText || 'el RIR indicado'} y apunta los kg que uses.`;
    else if (r.missingOneRm) instructions = `${fmtNum(r.percent)} % de tu 1RM (aún sin marca: pregunta a tu entrenador).`;
    exercises.push({
      id: newId(),
      exerciseId: String(row.exerciseId),
      exerciseName: exerciseNameById.get(String(row.exerciseId)) || '',
      order: i + 1,
      fromCycle: true,
      plannedSets: r.sets || 1,
      plannedReps: r.reps || '',
      loadValue: r.kg,
      ...(r.percent !== null ? { loadPercent: r.percent } : {}),
      loadType: row.loadType,
      restSeconds: 90,
      intensityType: r.effortValue !== null ? r.effort : '',
      intensityValue: r.effortValue,
      instructions,
      ...(cycle.trackLoads ? { trackLoads: true } : {})
    });
  });
  return { exercises, missing, occurrence: occ };
}

/* ── Generador de reglas ──
   Se parte de la primera columna (S1-A) de cada ejercicio y se rellenan las
   demás semanas: +N series/reps/kg/% por semana o RIR −N por semana. Las
   sesiones de la misma semana quedan iguales. Las semanas de descarga
   reducen el volumen (series) un X %. Cada función devuelve un ciclo nuevo
   (no toca el original) para poder deshacer. */
export const RULE_TYPES = [
  { value: 'sets', label: '+N series por semana' },
  { value: 'reps', label: '+N reps por semana' },
  { value: 'kg', label: '+N kg por semana' },
  { value: 'pct', label: '+N % por semana' },
  { value: 'rir', label: 'RIR −N por semana' },
  { value: 'deload', label: 'Semanas de descarga' }
];

export function applyRule(cycle, rule) {
  const targetIds = rule.rowId ? [rule.rowId] : cycle.rows.map(r => r.id);
  const step = Number(rule.step);
  const rows = cycle.rows.map(row => {
    if (!targetIds.includes(row.id)) return row;
    const cells = { ...row.cells };
    const base = cells[cellKey(1, 0)];

    if (rule.type === 'deload') {
      const factor = 1 - (Number(rule.percent) || 0) / 100;
      (rule.weeks || []).forEach(w => {
        for (let s = 0; s < cycle.perWeek; s += 1) {
          const key = cellKey(w, s);
          const cell = cells[key];
          const sets = numOf(cell?.sets);
          if (!cell || sets === null) continue;
          cells[key] = { ...cell, sets: Math.max(1, Math.round(sets * factor)) };
        }
      });
      return { ...row, cells };
    }

    if (!base || !Number.isFinite(step)) return row;
    const field = { sets: 'sets', reps: 'reps', kg: 'load', pct: 'load', rir: 'effortValue' }[rule.type];
    if (rule.type === 'kg' && row.loadType !== 'kg') return row;
    if (rule.type === 'pct' && row.loadType !== 'pct') return row;
    const start = numOf(base[field]);
    if (start === null) return row;           // sin valor de partida (o reps tipo "8-10")
    if (rule.type === 'rir' && base.effort === 'rpe') return row;

    for (let w = 1; w <= cycle.weeks; w += 1) {
      const delta = step * (w - 1);
      let value = rule.type === 'rir' ? Math.max(0, start - delta) : start + delta;
      if (rule.type === 'sets' || rule.type === 'reps') value = Math.max(1, Math.round(value));
      else value = Math.round(value * 100) / 100;
      for (let s = 0; s < cycle.perWeek; s += 1) {
        if (w === 1 && s === 0) continue;
        const key = cellKey(w, s);
        cells[key] = { ...(cells[key] || { sets: base.sets, reps: base.reps, load: base.load, effort: base.effort, effortValue: base.effortValue }), [field]: field === 'reps' ? String(value) : value };
      }
    }
    return { ...row, cells };
  });
  return { ...cycle, rows };
}

/* Al cambiar semanas o sesiones por semana se quitan las casillas que ya no existen. */
export function pruneCells(cycle) {
  const valid = new Set(occurrences(cycle).map(o => o.key));
  return {
    ...cycle,
    rows: cycle.rows.map(r => ({ ...r, cells: Object.fromEntries(Object.entries(r.cells).filter(([k]) => valid.has(k))) }))
  };
}

/* Mismo contenido (para saber si guardar cambió algo de verdad). */
export function sameContent(a, b) {
  const pick = (c) => JSON.stringify({ w: c.weeks, p: c.perWeek, t: !!c.trackLoads, r: c.rows.map(r => ({ e: r.exerciseId, l: r.loadType, c: r.cells })) });
  return pick(a) === pick(b);
}
