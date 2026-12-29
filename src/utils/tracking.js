import { toDateKey } from './dateUtils.js';
import { setEstimate } from './loadAnalytics.js';
import { savedAssessments } from './assessments.js';

/* Tarjeta Seguimiento de la ficha (fase 14): marcas de fuerza, tests y peso
   corporal en una sola lista. Funciones puras (sin Firestore); aquí no se
   copia ningún dato, solo se junta lo que ya está guardado. */

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const nf = new Intl.NumberFormat('es', { maximumFractionDigits: 2, useGrouping: false });
export const fmtNum = (v) => nf.format(v);
const round2 = (v) => Math.round(v * 100) / 100;

/** "22 dic" (con el año si no es el de hoy). */
export function shortDay(key, todayKey = toDateKey(new Date())) {
  const [y, m, d] = String(key || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return `${d} ${MONTHS[m - 1]}${String(y) === todayKey.slice(0, 4) ? '' : ` ${y}`}`;
}

/* Un test de tiempo se escribe "1:05,30" o "58,2" y se guarda en segundos. */
export function parseTime(text) {
  const t = String(text || '').trim().replace(',', '.');
  if (!/^(\d{1,3}:)?\d{1,3}(\.\d{1,3})?$/.test(t)) return null;
  const [a, b] = t.split(':');
  return b === undefined ? Number(a) : Number(a) * 60 + Number(b);
}
export function fmtTime(seconds) {
  if (seconds < 60) return `${fmtNum(round2(seconds))} s`;
  const m = Math.floor(seconds / 60);
  const s = round2(seconds - m * 60).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
  return `${m}:${s.split(',')[0].length < 2 ? '0' : ''}${s} min`;
}

/** 1RM (kg, un decimal) de una serie escrita en la ventana. Con una repetición
 *  sin RIR son los kilos; null si faltan datos o pasa de 12 repeticiones. */
export function oneRmFromSet({ load, reps, rir = null }) {
  const est = setEstimate({ load, reps, rir });
  return est ? Math.round(est.e1rm * 10) / 10 : null;
}

/** "112,5 kg × 4 · RIR 2" o '' si la marca no tiene serie. */
export function setText(mark, { withRir = false } = {}) {
  if (!(Number(mark?.load) > 0) || !(Number(mark?.reps) > 0)) return '';
  const rir = withRir && mark.rir !== null && mark.rir !== undefined ? ` · RIR ${fmtNum(mark.rir)}` : '';
  return `${fmtNum(mark.load)} kg × ${mark.reps}${rir}`;
}

const dayOf = (iso) => { const s = String(iso || ''); const d = s ? new Date(s.length === 10 ? `${s}T12:00:00` : s) : null; return d && !Number.isNaN(d.getTime()) ? toDateKey(d) : ''; };

/* El peso de la valoración y de la ficha es texto libre: "82,5", "82 kg"... */
const kgFromText = (t) => { const m = String(t ?? '').match(/\d+(?:[.,]\d+)?/); return m ? Number(m[0].replace(',', '.')) : null; };

/** Pesos corporales de todas partes: valoraciones, check-in y los añadidos en
 *  la ficha: [{ id, date, value, source: 'assessment'|'checkin'|'manual', ref }]. */
export function weightPointsOf({ assessments = [], checkins = [], bodyWeights = [] }) {
  return [
    ...savedAssessments(assessments).map(a => ({ id: `as-${a.id}`, date: a.date, value: kgFromText(a.sections?.personal?.weight), source: 'assessment', ref: a })),
    ...checkins.map(c => ({ id: `ci-${c.id || c.weekKey}`, date: String(c.weekKey || '').slice(0, 10), value: Number(c.weight) || null, source: 'checkin', ref: c })),
    ...bodyWeights.map(w => ({ id: w.id, date: w.date, value: Number(w.value) || null, source: 'manual', ref: w })),
  ].filter(p => p.date && p.value > 0).sort((a, b) => a.date.localeCompare(b.date));
}

export const WEIGHT_SOURCES = { assessment: 'Valoración', checkin: 'Check-in', manual: 'Añadido por ti', profile: 'Ficha' };

function finish(row) {
  const points = [...row.points].sort((a, b) => a.date.localeCompare(b.date) || String(a.at || '').localeCompare(String(b.at || '')));
  const last = points[points.length - 1] || null;
  const nums = points.filter(p => p.value !== null);
  const change = nums.length > 1 ? round2(nums[nums.length - 1].value - nums[0].value) : null;
  const dir = row.direction;
  const tone = !change || dir === 'neutral' ? 'flat' : (change > 0) === (dir !== 'lower') ? 'up' : 'down';
  return { ...row, points, last, change, tone };
}

/** Filas de la tarjeta, de lo más reciente a lo más antiguo:
 *  { key, kind: 'fuerza'|'test'|'peso', refId, name, unit, direction, points, last, change, tone, format }.
 *  `proposal` = posible récord de ese ejercicio (recordProposals), si lo hay.
 *  Cada punto: { id, date, value, text, detail, source, editable, edit: { type, item } }. */
export function buildTrackingRows({ marks = [], testResults = [], definitions = [], assessments = [], checkins = [], bodyWeights = [], profileWeight = null, proposals = new Map() }) {
  const rows = new Map();
  const resultById = new Map(testResults.map(r => [String(r.id), r]));
  // Tests escritos en una valoración: se ven, pero se editan allí.
  const fromAssessment = new Set(assessments.flatMap(a => (a.quant || []).map(q => q.resultId).filter(Boolean).map(String)));
  const asStrength = new Set(); // tests de 1RM que ya salen como marca de su ejercicio

  marks.forEach(m => {
    if (!m?.exerciseId || !(Number(m.value) > 0)) return;
    const key = `f:${m.exerciseId}`;
    if (!rows.has(key)) rows.set(key, { key, kind: 'fuerza', refId: String(m.exerciseId), name: m.exerciseName || 'Ejercicio', unit: 'kg', direction: 'higher', points: [] });
    const row = rows.get(key);
    if (m.exerciseName && row.name === 'Ejercicio') row.name = m.exerciseName;
    const point = { id: String(m.id), date: String(m.date || '').slice(0, 10), at: m.createdAt, value: Math.round(Number(m.value) * 10) / 10, detail: setText(m), detailLong: setText(m, { withRir: true }), source: m.source || 'coach', editable: true, edit: { type: 'fuerza', item: m } };
    if (m.source === 'test') {
      const rid = String(m.id).replace(/^test-/, '');
      asStrength.add(rid);
      point.testDefinitionId = String(resultById.get(rid)?.testDefinitionId || '');
      point.editable = !fromAssessment.has(rid);
      point.edit = { type: 'test', item: resultById.get(rid) };
    }
    row.points.push(point);
  });

  proposals.forEach((p, exerciseId) => {
    const key = `f:${exerciseId}`;
    if (!rows.has(key)) rows.set(key, { key, kind: 'fuerza', refId: exerciseId, name: p.exerciseName || 'Ejercicio', unit: 'kg', direction: 'higher', points: [] });
    rows.get(key).proposal = p;
  });

  const defById = new Map(definitions.map(d => [String(d.id), d]));
  testResults.forEach(r => {
    const def = defById.get(String(r.testDefinitionId));
    if (!def || asStrength.has(String(r.id))) return;
    const date = dayOf(r.performedAt || r.createdAt);
    const value = r.numericValue === null || r.numericValue === undefined || r.numericValue === '' || !Number.isFinite(Number(r.numericValue)) ? null : Number(r.numericValue);
    const text = value !== null ? '' : typeof r.booleanValue === 'boolean' ? (r.booleanValue ? 'Pasa' : 'No pasa') : String(r.textValue || '').trim();
    if (!date || (value === null && !text)) return;
    const key = `t:${def.id}`;
    if (!rows.has(key)) {
      const dir = def.comparisonDirection;
      rows.set(key, { key, kind: 'test', refId: String(def.id), name: def.name, unit: def.valueType === 'time' ? '' : (r.unit || def.defaultUnit || def.unit || ''), time: def.valueType === 'time', direction: dir === 'lower' || dir === 'neutral' ? dir : 'higher', points: [] });
    }
    const own = fromAssessment.has(String(r.id));
    rows.get(key).points.push({ id: String(r.id), date, at: r.createdAt, value, text, detail: '', source: own ? 'assessment' : 'manual', editable: !own, edit: { type: 'test', item: r } });
  });

  const weights = weightPointsOf({ assessments, checkins, bodyWeights });
  const profile = kgFromText(profileWeight);
  if (!weights.length && profile > 0) weights.push({ id: 'ficha', date: '', value: profile, source: 'profile', ref: null });
  if (weights.length) {
    rows.set('p', { key: 'p', kind: 'peso', refId: '', name: 'Peso corporal', unit: 'kg', direction: 'neutral',
      points: weights.map(w => ({ id: w.id, date: w.date, at: w.ref?.createdAt, value: w.value, detail: '', source: w.source, editable: w.source === 'manual', edit: { type: 'peso', item: w.ref } })) });
  }

  const dateOf = (r) => r.last?.date || r.proposal?.date || '';
  return [...rows.values()].map(finish)
    .sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || a.name.localeCompare(b.name, 'es'));
}

/** Valor de un punto con su unidad: "131 kg", "1:05,3 min", "Pasa". */
export function pointText(row, point) {
  if (!point) return '';
  if (point.value === null) return point.text;
  if (row.time) return fmtTime(point.value);
  return `${fmtNum(point.value)}${row.unit ? ` ${row.unit}` : ''}`;
}

/** Cambio desde la primera: "+12,5" (los de tiempo, en segundos). */
export const changeText = (change) => `${change > 0 ? '+' : change < 0 ? '−' : ''}${fmtNum(Math.abs(change))}`;

/** Fila de un hito de la línea de tiempo (un test de 1RM vive en su ejercicio). */
export function rowKeyFor(rows, { exerciseId, definitionId }) {
  if (exerciseId) return rows.find(r => r.key === `f:${exerciseId}`)?.key || null;
  if (definitionId) return (rows.find(r => r.key === `t:${definitionId}`) || rows.find(r => r.points.some(p => p.testDefinitionId === String(definitionId))))?.key || null;
  return null;
}
