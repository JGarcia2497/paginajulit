import { testSeries } from './periodicTests';
import { oneRmOf } from './marks';

/* Objetivos del deportista (fase 9c). Funciones puras.
   Un objetivo es de tipo 'test' (último resultado de un test), 'oneRm' (Marca
   1RM de un ejercicio), 'weight' (peso corporal) o 'text' (texto libre). En los
   dos primeros el valor actual sale solo; en peso y texto se escribe a mano. */

export const GOAL_TYPES = [
  { value: 'test', label: 'Test' },
  { value: 'oneRm', label: '1RM' },
  { value: 'weight', label: 'Peso' },
  { value: 'text', label: 'Texto' },
];
export const GOAL_STATUS = {
  active: { label: 'Activo', color: 'var(--accent)' },
  achieved: { label: 'Conseguido', color: 'var(--green)' },
  discarded: { label: 'Descartado', color: 'var(--gray-400)' },
};

/** Valor actual de un objetivo (número) o null. */
export function goalCurrent(goal, { testResults = [], definitions = [], markMap = null } = {}) {
  if (goal.type === 'test') {
    const def = definitions.find(d => String(d.id) === String(goal.testDefinitionId));
    if (!def) return null;
    const { points } = testSeries(def, testResults);
    return points.length ? points[points.length - 1].value : null;
  }
  if (goal.type === 'oneRm') return oneRmOf(markMap, goal.exerciseId);
  if (goal.type === 'weight') {
    const v = Number(goal.currentValue);
    return goal.currentValue === null || goal.currentValue === undefined || Number.isNaN(v) ? null : v;
  }
  return null;
}

/** Progreso 0–100 desde el valor inicial hasta la meta (también si la meta es
 *  bajar). null si faltan datos o el objetivo es de texto. */
export function goalProgress(goal, current) {
  if (goal.type === 'text') return null;
  const start = goal.startValue, target = goal.targetValue;
  if (start === null || start === undefined || target === null || target === undefined || current === null || current === undefined) return null;
  if (start === target) return current === target ? 100 : 0;
  const pct = ((current - start) / (target - start)) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

/** ¿Pasó la fecha límite de un objetivo activo? */
export const goalOverdue = (goal, todayKey) => goal.status === 'active' && !!goal.deadline && goal.deadline < todayKey;
