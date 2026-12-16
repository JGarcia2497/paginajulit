import { describe, it, expect } from 'vitest';
import { goalCurrent, goalProgress, goalOverdue } from '../src/utils/goals.js';

const defs = [{ id: 'cmj', name: 'CMJ', comparisonDirection: 'higher' }];
const results = [
  { id: 1, testDefinitionId: 'cmj', numericValue: 30, performedAt: '2026-10-01T10:00:00' },
  { id: 2, testDefinitionId: 'cmj', numericValue: 34, performedAt: '2026-11-01T10:00:00' },
];
const markMap = new Map([['sq', { latest: { value: 120 }, history: [] }]]);

describe('Objetivos', () => {
  it('el valor actual sale del último test o de la Marca', () => {
    expect(goalCurrent({ type: 'test', testDefinitionId: 'cmj' }, { testResults: results, definitions: defs })).toBe(34);
    expect(goalCurrent({ type: 'test', testDefinitionId: 'otro' }, { testResults: results, definitions: defs })).toBeNull();
    expect(goalCurrent({ type: 'oneRm', exerciseId: 'sq' }, { markMap })).toBe(120);
    expect(goalCurrent({ type: 'oneRm', exerciseId: 'dl' }, { markMap })).toBeNull();
  });

  it('el peso y el texto se actualizan a mano', () => {
    expect(goalCurrent({ type: 'weight', currentValue: 78.5 })).toBe(78.5);
    expect(goalCurrent({ type: 'weight', currentValue: null })).toBeNull();
    expect(goalCurrent({ type: 'text' })).toBeNull();
  });

  it('progreso entre el inicio y la meta, también si la meta es bajar', () => {
    expect(goalProgress({ type: 'oneRm', startValue: 100, targetValue: 140 }, 120)).toBe(50);
    expect(goalProgress({ type: 'weight', startValue: 80, targetValue: 75 }, 77)).toBe(60);
    expect(goalProgress({ type: 'oneRm', startValue: 100, targetValue: 140 }, 90)).toBe(0);
    expect(goalProgress({ type: 'oneRm', startValue: 100, targetValue: 140 }, 150)).toBe(100);
    expect(goalProgress({ type: 'oneRm', startValue: null, targetValue: 140 }, 120)).toBeNull();
    expect(goalProgress({ type: 'text', startValue: 1, targetValue: 2 }, 1)).toBeNull();
  });

  it('fecha límite vencida solo en los activos', () => {
    expect(goalOverdue({ status: 'active', deadline: '2026-12-01' }, '2026-12-16')).toBe(true);
    expect(goalOverdue({ status: 'achieved', deadline: '2026-12-01' }, '2026-12-16')).toBe(false);
    expect(goalOverdue({ status: 'active', deadline: null }, '2026-12-16')).toBe(false);
  });
});
