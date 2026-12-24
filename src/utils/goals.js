import { testSeries } from './periodicTests';
import { oneRmOf } from './marks';

/* Objetivos del deportista (fase 9c, medibles en la fase 12). Funciones puras.
   Un objetivo es de tipo 'oneRm' (Marca 1RM de un ejercicio), 'test' (último
   resultado de un test), 'weight' (peso corporal) o 'text' (libre). En los
   tres primeros el valor actual sale solo; el libre se escribe a mano. */

export const GOAL_TYPES = [
  { value: 'oneRm', label: '1RM' },
  { value: 'test', label: 'Test' },
  { value: 'weight', label: 'Peso' },
  { value: 'text', label: 'Libre' },
];
export const GOAL_STATUS = {
  active: { label: 'Activo', color: 'var(--accent)' },
  achieved: { label: 'Conseguido', color: 'var(--green)' },
  discarded: { label: 'Descartado', color: 'var(--gray-400)' },
};

const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

/** Último peso corporal (valoraciones y check-in): [{date, value}] → número o null. */
export const latestWeight = (points) => {
  const list = (points || []).filter(p => p && p.date && Number(p.value) > 0).sort((a, b) => a.date.localeCompare(b.date));
  return list.length ? Number(list[list.length - 1].value) : null;
};

/** Valor actual de un objetivo (número) o null. `weightPoints` son los pesos
 *  de las valoraciones y los check-in. */
export function goalCurrent(goal, { testResults = [], definitions = [], markMap = null, weightPoints = [] } = {}) {
  if (goal.type === 'test') {
    const def = definitions.find(d => String(d.id) === String(goal.testDefinitionId));
    if (!def) return null;
    const { points } = testSeries(def, testResults);
    return points.length ? points[points.length - 1].value : null;
  }
  if (goal.type === 'oneRm') return oneRmOf(markMap, goal.exerciseId);
  if (goal.type === 'weight') return latestWeight(weightPoints) ?? num(goal.currentValue);
  return num(goal.currentValue);
}

/** Unidad que se enseña: la del objetivo, o la del test / kg. */
export function goalUnit(goal, definitions = []) {
  if (goal.unit) return goal.unit;
  if (goal.type === 'oneRm' || goal.type === 'weight') return 'kg';
  if (goal.type === 'test') {
    const def = definitions.find(d => String(d.id) === String(goal.testDefinitionId));
    return def?.defaultUnit || def?.unit || '';
  }
  return '';
}

/** ¿Tiene valor inicial y meta numéricos (se puede medir el progreso)? */
export const goalMeasurable = (goal) => num(goal.startValue) !== null && num(goal.targetValue) !== null;

/** Progreso 0–100 desde el valor inicial hasta la meta (también si la meta es
 *  bajar, como en un test que mejora bajando). null si faltan datos. */
export function goalProgress(goal, current) {
  const start = num(goal.startValue), target = num(goal.targetValue), cur = num(current);
  if (start === null || target === null || cur === null) return null;
  if (start === target) return cur === target ? 100 : 0;
  const pct = ((cur - start) / (target - start)) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

/** ¿Se ha llegado a la meta? Si la meta está por debajo del inicio, vale bajar. */
export function goalReached(goal, current) {
  const start = num(goal.startValue), target = num(goal.targetValue), cur = num(current);
  if (start === null || target === null || cur === null) return false;
  return target >= start ? cur >= target : cur <= target;
}

/** ¿Pasó la fecha límite de un objetivo activo? */
export const goalOverdue = (goal, todayKey) => goal.status === 'active' && !!goal.deadline && goal.deadline < todayKey;

const nf = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });
const f = (v) => nf.format(v);

/** "100 → 108 de 120 kg" (sin valor actual: "Meta 120 kg"). */
export function goalLine(goal, current, unit) {
  const u = unit ? ` ${unit}` : '';
  const start = num(goal.startValue), target = num(goal.targetValue), cur = num(current);
  if (target === null) return '';
  if (cur === null) return `Meta ${f(target)}${u}`;
  if (start === null || start === cur) return `${f(cur)} de ${f(target)}${u}`;
  return `${f(start)} → ${f(cur)} de ${f(target)}${u}`;
}

/** Objetivos que salen en la tarjeta: los activos, por fecha límite (sin fecha, al final) y alta. */
export function activeGoalsSorted(goals) {
  return (goals || []).filter(g => g.status === 'active').sort((a, b) =>
    (a.deadline || '9999').localeCompare(b.deadline || '9999') || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
}

/* Todo lo que hace falta para pintar un objetivo (valor actual, progreso,
   línea de texto...). `ctx` = { testResults, definitions, markMap, weightPoints }. */
export function describeGoal(goal, ctx) {
  const current = goalCurrent(goal, ctx);
  const unit = goalUnit(goal, ctx?.definitions);
  const measurable = goalMeasurable(goal);
  return {
    current, unit, measurable,
    pct: measurable ? goalProgress(goal, current) : null,
    reached: measurable && goalReached(goal, current),
    line: measurable ? goalLine(goal, current, unit) : (goal.targetText || ''),
  };
}

