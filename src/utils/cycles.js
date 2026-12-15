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
      cells: { ...(r.cells || {}) },
      ...(Array.isArray(r.rules) ? { rules: r.rules.map(x => ({ ...x })), manual: { ...(r.manual || {}) } } : {})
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

/* ── Reglas (fase 9b) ──
   Un ejercicio puede tener varias reglas a la vez (`row.rules`). Se aplican
   EN ORDEN sobre los valores base y se recalculan al añadir, quitar o
   reordenar una:
   - Base de cada sesión: su casilla de la semana 1 si la escribió el
     entrenador (marcada en `row.manual`) y, si no, la S1-A.
   - Las casillas de las semanas 2+ salen de la base más las reglas, salvo las
     que el entrenador editó a mano (`row.manual[clave]`): esas ya no siguen
     las reglas.
   - Una regla lleva `scope`: 'all' o la lista de sesiones (0 = A, 1 = B…).
   - `rules` solo existe en las filas que ya han usado reglas: los ciclos
     antiguos (sin `rules`) no se recalculan nunca.
   Todo son funciones puras que devuelven un ciclo nuevo (para deshacer). */
export const RULE_TYPES = [
  { value: 'sets', label: '+N series por semana' },
  { value: 'reps', label: '+N reps por semana' },
  { value: 'kg', label: '+N kg por semana' },
  { value: 'pct', label: '+N % por semana' },
  { value: 'rir', label: 'RIR −N por semana' },
  { value: 'deload', label: 'Semana de descarga' }
];

const ruleHits = (rule, s) => rule.scope === 'all' || !Array.isArray(rule.scope) || rule.scope.includes(s);

/* Una regla sobre una casilla ya calculada de la semana `w`. */
function applyRuleToCell(row, cell, rule, w) {
  const out = { ...cell };
  const delta = w - 1;
  if (rule.type === 'deload') {
    if ((rule.weeks || []).includes(w)) {
      const sets = numOf(out.sets);
      if (sets !== null) out.sets = Math.max(1, Math.round(sets * (1 - (Number(rule.percent) || 0) / 100)));
    }
    return out;
  }
  const step = Number(rule.step);
  if (!Number.isFinite(step)) return out;
  if (rule.type === 'sets') {
    const v = numOf(out.sets);
    if (v !== null) out.sets = Math.max(1, Math.round(v + step * delta));
  } else if (rule.type === 'reps') {
    const reps = String(out.reps ?? '').trim();
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(reps);
    if (/^\d+$/.test(reps)) out.reps = String(Math.max(1, Math.round(Number(reps) + step * delta)));
    else if (range) out.reps = `${Math.max(1, Math.round(Number(range[1]) + step * delta))}-${Math.max(1, Math.round(Number(range[2]) + step * delta))}`;
  } else if (rule.type === 'kg' || rule.type === 'pct') {
    if ((rule.type === 'kg') !== (row.loadType === 'kg')) return out;
    const v = numOf(out.load);
    if (v !== null) out.load = Math.round((v + step * delta) * 100) / 100;
  } else if (rule.type === 'rir') {
    const v = numOf(out.effortValue);
    if (v !== null && out.effort !== 'rpe') out.effortValue = Math.max(0, v - step * delta);
  }
  return out;
}

/* Recalcula las casillas derivadas de una fila con reglas. */
export function recomputeRow(cycle, row) {
  if (!Array.isArray(row.rules)) return row;
  const manual = row.manual || {};
  const cells = { ...row.cells };
  const root = cells[cellKey(1, 0)] || null;
  for (let w = 1; w <= cycle.weeks; w += 1) {
    for (let s = 0; s < cycle.perWeek; s += 1) {
      if (w === 1 && s === 0) continue;
      const key = cellKey(w, s);
      if (manual[key]) continue;
      const own = manual[cellKey(1, s)] ? cells[cellKey(1, s)] : null;
      const base = own || root;
      if (!base) { if (row.rules.length > 0) delete cells[key]; continue; }
      if (row.rules.length === 0 && !cells[key] && w > 1) continue;
      let cell = { ...base };
      if (w > 1) row.rules.forEach(rule => { if (ruleHits(rule, s)) cell = applyRuleToCell(row, cell, rule, w); });
      cells[key] = cell;
    }
  }
  return { ...row, cells };
}

const withRows = (cycle, rows) => ({ ...cycle, rows });
export const recomputeCycle = (cycle) => withRows(cycle, cycle.rows.map(r => recomputeRow(cycle, r)));

/* Inicializa `rules` en una fila que aún no las usaba: las casillas de la
   semana 1 que ya había (sesiones B, C…) pasan a ser base propia. */
function startRules(row) {
  if (Array.isArray(row.rules)) return row;
  const manual = { ...(row.manual || {}) };
  Object.keys(row.cells).forEach(k => { if (k.startsWith('1-') && k !== '1-0') manual[k] = true; });
  return { ...row, rules: [], manual };
}

const ruleApplies = (rule, row) => !((rule.type === 'kg' && row.loadType !== 'kg') || (rule.type === 'pct' && row.loadType !== 'pct'));

/* Añade una regla a todos los ejercicios (rowId null) o a uno.
   → { cycle, applied: nº de ejercicios a los que se añadió } */
export function addRule(cycle, rule, rowId = null) {
  let applied = 0;
  const id = rule.id || `r-${Math.random().toString(36).slice(2, 9)}`;
  const rows = cycle.rows.map(row => {
    if (rowId && row.id !== rowId) return row;
    if (!ruleApplies(rule, row)) return row;
    applied += 1;
    const r = startRules(row);
    return recomputeRow(cycle, { ...r, rules: [...r.rules, { ...rule, id: `${id}-${row.id}` }] });
  });
  return { cycle: withRows(cycle, rows), applied };
}

export function removeRule(cycle, rowId, ruleId) {
  return withRows(cycle, cycle.rows.map(row => (row.id !== rowId ? row : recomputeRow(cycle, { ...row, rules: (row.rules || []).filter(r => r.id !== ruleId) }))));
}

export function moveRule(cycle, rowId, ruleId, dir) {
  return withRows(cycle, cycle.rows.map(row => {
    if (row.id !== rowId) return row;
    const rules = [...(row.rules || [])];
    const i = rules.findIndex(r => r.id === ruleId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= rules.length) return row;
    [rules[i], rules[j]] = [rules[j], rules[i]];
    return recomputeRow(cycle, { ...row, rules });
  }));
}

/* Edición a mano de una casilla: deja de seguir las reglas (salvo S1-A). */
export function setCellValue(cycle, rowId, key, cell) {
  return withRows(cycle, cycle.rows.map(row => {
    if (row.id !== rowId) return row;
    let next = { ...row, cells: { ...row.cells, [key]: cell } };
    if (Array.isArray(row.rules) && key !== cellKey(1, 0)) next.manual = { ...(row.manual || {}), [key]: true };
    return recomputeRow(cycle, next);
  }));
}

/* Vaciar una casilla. */
export function clearCell(cycle, rowId, key) {
  return withRows(cycle, cycle.rows.map(row => {
    if (row.id !== rowId) return row;
    const cells = { ...row.cells };
    delete cells[key];
    const manual = { ...(row.manual || {}) };
    delete manual[key];
    return recomputeRow(cycle, { ...row, cells, manual });
  }));
}

/* La casilla vuelve a seguir las reglas. */
export function followRules(cycle, rowId, key) {
  return withRows(cycle, cycle.rows.map(row => {
    if (row.id !== rowId) return row;
    const manual = { ...(row.manual || {}) };
    delete manual[key];
    return recomputeRow(cycle, { ...row, manual });
  }));
}

/* "Copiar a las siguientes": solo a las apariciones posteriores (sesiones
   siguientes de la misma semana y semanas siguientes), nunca a las anteriores. */
export function copyToFollowing(cycle, rowId, key) {
  const occs = occurrences(cycle);
  const from = occs.findIndex(o => o.key === key);
  return withRows(cycle, cycle.rows.map(row => {
    if (row.id !== rowId || from < 0 || !row.cells[key]) return row;
    const cells = { ...row.cells };
    const manual = { ...(row.manual || {}) };
    occs.slice(from + 1).forEach(o => {
      cells[o.key] = { ...row.cells[key] };
      if (Array.isArray(row.rules)) manual[o.key] = true;
    });
    return { ...row, cells, ...(Array.isArray(row.rules) ? { manual } : {}) };
  }));
}

/* Texto corto de una regla para el chip: "+1 serie/sem · solo A". */
export function ruleText(rule, perWeek = 1) {
  const n = (v) => fmtNum(Number(v));
  let main = '';
  if (rule.type === 'sets') main = `+${n(rule.step)} ${Number(rule.step) === 1 ? 'serie' : 'series'}/sem`;
  else if (rule.type === 'reps') main = `+${n(rule.step)} rep${Number(rule.step) === 1 ? '' : 's'}/sem`;
  else if (rule.type === 'kg') main = `+${n(rule.step)} kg/sem`;
  else if (rule.type === 'pct') main = `+${n(rule.step)} %/sem`;
  else if (rule.type === 'rir') main = `RIR −${n(rule.step)}/sem`;
  else main = `Descarga ${(rule.weeks || []).map(w => `S${w}`).join(', ')} −${n(rule.percent)} %`;
  const sc = Array.isArray(rule.scope) && rule.scope.length > 0 && rule.scope.length < perWeek
    ? ` · solo ${rule.scope.map(sessionLetter).join(', ')}` : '';
  return main + sc;
}

/* ── Volumen semanal ──
   Series totales y tonelaje (series × reps × kg) de una semana. Con carga en
   % del 1RM o por RIR hacen falta los kg del cliente (sus Marcas): en % salen
   del 1RM y por RIR se estiman con el 1RM y las reps + RIR (Epley).
   → { sets, tonnage (kg) | null, needsClient, unknown: nº de ejercicios sin kg } */
const repsAvg = (reps) => {
  const t = String(reps ?? '').trim();
  const r = /^(\d+)\s*-\s*(\d+)$/.exec(t);
  if (r) return (Number(r[1]) + Number(r[2])) / 2;
  return /^\d+$/.test(t) ? Number(t) : null;
};
export function weekVolume(cycle, week, markMap = null) {
  let sets = 0;
  let tonnage = 0;
  let needsClient = false;
  let unknown = 0;
  cycle.rows.forEach(row => {
    for (let s = 0; s < cycle.perWeek; s += 1) {
      const cell = row.cells[cellKey(week, s)];
      const n = numOf(cell?.sets);
      if (!cell || n === null) continue;
      sets += n;
      const reps = repsAvg(cell.reps);
      let kg = null;
      if (row.loadType === 'kg') kg = numOf(cell.load);
      else if (!markMap) { needsClient = true; continue; }
      else {
        const oneRm = oneRmOf(markMap, row.exerciseId);
        if (row.loadType === 'pct') kg = numOf(cell.load) !== null ? kgFromPercent(numOf(cell.load), oneRm) : null;
        else if (oneRm !== null && reps !== null && numOf(cell.effortValue) !== null) {
          kg = Math.round((oneRm / (1 + (reps + numOf(cell.effortValue)) / 30)) * 2) / 2;
        }
      }
      if (kg === null || reps === null) { unknown += 1; continue; }
      tonnage += n * reps * kg;
    }
  });
  return { sets, tonnage: needsClient ? null : Math.round(tonnage), needsClient, unknown };
}

/* Al cambiar semanas o sesiones por semana se quitan las casillas que ya no existen. */
export function pruneCells(cycle) {
  const valid = new Set(occurrences(cycle).map(o => o.key));
  return {
    ...cycle,
    rows: cycle.rows.map(r => ({
      ...r,
      cells: Object.fromEntries(Object.entries(r.cells).filter(([k]) => valid.has(k))),
      ...(r.manual ? { manual: Object.fromEntries(Object.entries(r.manual).filter(([k]) => valid.has(k))) } : {})
    }))
  };
}

/* Mismo contenido (para saber si guardar cambió algo de verdad). */
export function sameContent(a, b) {
  const pick = (c) => JSON.stringify({ w: c.weeks, p: c.perWeek, t: !!c.trackLoads, r: c.rows.map(r => ({ e: r.exerciseId, l: r.loadType, c: r.cells })) });
  return pick(a) === pick(b);
}
