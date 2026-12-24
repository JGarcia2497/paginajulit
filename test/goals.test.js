import { describe, it, expect } from 'vitest';
import { goalCurrent, goalProgress, goalOverdue, goalReached, goalLine, goalMeasurable, activeGoalsSorted } from '../src/utils/goals.js';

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

  it('el peso sale del último peso registrado; el libre se escribe a mano', () => {
    const weightPoints = [{ date: '2026-10-01', value: 80 }, { date: '2026-12-01', value: 78 }, { date: '2026-11-01', value: 79 }];
    expect(goalCurrent({ type: 'weight', currentValue: 70 }, { weightPoints })).toBe(78);
    expect(goalCurrent({ type: 'weight', currentValue: 78.5 })).toBe(78.5);
    expect(goalCurrent({ type: 'weight', currentValue: null })).toBeNull();
    expect(goalCurrent({ type: 'text', currentValue: 12 })).toBe(12);
    expect(goalCurrent({ type: 'text' })).toBeNull();
  });

  it('progreso entre el inicio y la meta, también si la meta es bajar', () => {
    expect(goalProgress({ type: 'oneRm', startValue: 100, targetValue: 140 }, 120)).toBe(50);
    expect(goalProgress({ type: 'weight', startValue: 80, targetValue: 75 }, 77)).toBe(60);
    expect(goalProgress({ type: 'oneRm', startValue: 100, targetValue: 140 }, 90)).toBe(0);
    expect(goalProgress({ type: 'oneRm', startValue: 100, targetValue: 140 }, 150)).toBe(100);
    expect(goalProgress({ type: 'oneRm', startValue: null, targetValue: 140 }, 120)).toBeNull();
    expect(goalProgress({ type: 'text', startValue: 1, targetValue: 2 }, 1.5)).toBe(50);
    expect(goalProgress({ type: 'text', startValue: null, targetValue: 2 }, 1)).toBeNull();
  });

  it('meta alcanzada, también en los tests que mejoran bajando', () => {
    expect(goalReached({ startValue: 100, targetValue: 120 }, 120)).toBe(true);
    expect(goalReached({ startValue: 100, targetValue: 120 }, 119)).toBe(false);
    expect(goalReached({ startValue: 12, targetValue: 10 }, 9.8)).toBe(true);
    expect(goalReached({ startValue: 12, targetValue: 10 }, 11)).toBe(false);
    expect(goalReached({ startValue: 12, targetValue: 10 }, null)).toBe(false);
  });

  it('la línea de texto: inicio → actual de meta', () => {
    expect(goalLine({ startValue: 100, targetValue: 120 }, 108, 'kg')).toBe('100 → 108 de 120 kg');
    expect(goalLine({ startValue: 100, targetValue: 120 }, null, 'kg')).toBe('Meta 120 kg');
    expect(goalLine({ startValue: 100, targetValue: 120.5 }, 100, '')).toBe('100 de 120,5');
    expect(goalMeasurable({ startValue: 1, targetValue: 2 })).toBe(true);
    expect(goalMeasurable({ startValue: null, targetValue: 2 })).toBe(false);
  });

  it('los activos salen por fecha límite y, sin fecha, al final', () => {
    const list = [
      { id: 'a', status: 'active', deadline: null, createdAt: '1' },
      { id: 'b', status: 'active', deadline: '2026-12-01', createdAt: '2' },
      { id: 'c', status: 'achieved', deadline: '2026-01-01', createdAt: '3' },
      { id: 'd', status: 'active', deadline: '2026-06-01', createdAt: '4' },
    ];
    expect(activeGoalsSorted(list).map(g => g.id)).toEqual(['d', 'b', 'a']);
  });

  it('fecha límite vencida solo en los activos', () => {
    expect(goalOverdue({ status: 'active', deadline: '2026-12-01' }, '2026-12-16')).toBe(true);
    expect(goalOverdue({ status: 'achieved', deadline: '2026-12-01' }, '2026-12-16')).toBe(false);
    expect(goalOverdue({ status: 'active', deadline: null }, '2026-12-16')).toBe(false);
  });
});
