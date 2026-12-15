import { describe, it, expect } from 'vitest';
import { testFrequency, cleanExtras, pendingTestsFor, testSeries, isJumpTest, JUMP_TESTS } from '../src/utils/periodicTests.js';

const def = (id, frequencyWeeks, extra = {}) => ({ id, name: id, frequencyWeeks, ...extra });
const r = (testDefinitionId, day, numericValue = 40) => ({ id: `${testDefinitionId}${day}`, testDefinitionId, performedAt: `${day}T10:00:00`, numericValue });

describe('Tests periódicos', () => {
  it('la frecuencia solo vale entre 1 y 52 semanas enteras', () => {
    expect(testFrequency(def('a', 6))).toBe(6);
    expect(testFrequency(def('a', '4'))).toBe(4);
    expect(testFrequency(def('a', 0))).toBeNull();
    expect(testFrequency(def('a', 1.5))).toBeNull();
    expect(testFrequency(def('a', 60))).toBeNull();
    expect(testFrequency(def('a', null))).toBeNull();
  });
  it('pendiente si nunca se hizo o si pasó la frecuencia', () => {
    const defs = [def('cmj', 4), def('sj', 8), def('libre', null), def('nuevo', 4)];
    const res = [r('cmj', '2026-11-01'), r('sj', '2026-11-20')];
    const p = pendingTestsFor(defs, res, '2026-12-16');
    expect(p.map(x => x.def.id)).toEqual(['nuevo', 'cmj']); // nuevo (nunca) primero; sj aún no toca; libre no es periódico
    expect(p[1].lastDate).toBe('2026-11-01');
    expect(p[1].daysLate).toBe(45 - 28);
  });
  it('justo en la fecha no está pendiente y usa el resultado más reciente', () => {
    const res = [r('cmj', '2026-10-01'), r('cmj', '2026-11-18')];
    expect(pendingTestsFor([def('cmj', 4)], res, '2026-12-16')).toEqual([]); // 28 días exactos
    expect(pendingTestsFor([def('cmj', 4)], res, '2026-12-17')).toHaveLength(1);
  });
  it('métricas extra: solo con nombre y número', () => {
    expect(cleanExtras([{ label: ' Tiempo de vuelo ', value: '512,5', unit: 'ms' }, { label: '', value: 3 }, { label: 'x', value: 'abc' }]))
      .toEqual([{ label: 'Tiempo de vuelo', value: 512.5, unit: 'ms' }]);
  });
  it('serie y mejor marca según la dirección', () => {
    const res = [r('cmj', '2026-10-01', 38), r('cmj', '2026-11-01', 42), r('cmj', '2026-12-01', 40), r('otro', '2026-12-01', 99)];
    const s = testSeries(def('cmj', 4), res);
    expect(s.points.map(p => p.value)).toEqual([38, 42, 40]);
    expect(s.best.value).toBe(42);
    expect(testSeries(def('cmj', 4, { comparisonDirection: 'lower' }), res).best.value).toBe(38);
  });
  it('catálogo de saltos', () => {
    expect(JUMP_TESTS.map(t => t.short)).toEqual(['CMJ', 'SJ', 'ABK', 'DJ']);
    expect(isJumpTest({ isJump: true })).toBe(true);
    expect(isJumpTest({})).toBe(false);
  });
});
