import { describe, it, expect } from 'vitest';
import { normalizeCycle, occurrences, addRule, removeRule, setCellValue, copyToFollowing, weekVolume, recomputeCycle, cellText, appearanceExercises, rowsMissingMark, pruneCells } from '../src/utils/cycles.js';
import { buildMarkMap, kgFromPercent, isOneRmTest, marksFromTests } from '../src/utils/marks.js';

const base = () => normalizeCycle({
  weeks: 4, perWeek: 2,
  rows: [
    { id: 'r1', exerciseId: 'e1', loadType: 'pct', cells: { '1-0': { sets: 3, reps: '8', load: 70, effort: 'rir', effortValue: 3 } } },
    { id: 'r2', exerciseId: 'e2', loadType: 'kg', cells: { '1-0': { sets: 3, reps: '10', load: 40, effort: 'rir', effortValue: 2 } } }
  ]
});

describe('Ciclos', () => {
  it('apariciones = semanas × sesiones por semana, con nombre S1-A', () => {
    const occ = occurrences(base());
    expect(occ).toHaveLength(8);
    expect(occ[0].label).toBe('S1-A');
    expect(occ[3].label).toBe('S2-B');
  });

  it('regla +N % y RIR −N parten de la primera columna', () => {
    let c = addRule(base(), { type: 'pct', step: 2.5, scope: 'all' }, 'r1').cycle;
    c = addRule(c, { type: 'rir', step: 1, scope: 'all' }).cycle;
    expect(cellText(c.rows[0], c.rows[0].cells['3-1'])).toBe('3×8 · 75 % · RIR 1');
    // el kg fijo no se toca con una regla de %
    expect(c.rows[1].cells['2-0'].load).toBe(40);
  });

  it('la descarga reduce las series de esa semana y no baja de 1', () => {
    const c = addRule(addRule(base(), { type: 'sets', step: 1, scope: 'all' }).cycle, { type: 'deload', weeks: [4], percent: 50, scope: 'all' }).cycle;
    expect(c.rows[0].cells['4-0'].sets).toBe(3); // 6 series × 0,5
    expect(c.rows[0].cells['3-0'].sets).toBe(5);
  });

  it('no modifica el ciclo original (para poder deshacer)', () => {
    const original = base();
    addRule(original, { type: 'sets', step: 1, scope: 'all' });
    expect(original.rows[0].cells['2-0']).toBeUndefined();
  });

  it('la aparición calcula los kg con el 1RM del deportista', () => {
    const c = addRule(base(), { type: 'pct', step: 5, scope: 'all' }, 'r1').cycle;
    const markMap = buildMarkMap([{ exerciseId: 'e1', exerciseName: 'Sentadilla', value: 100, date: '2026-01-01' }]);
    const { exercises, missing } = appearanceExercises(c, 2, { markMap, exerciseNameById: new Map([['e1', 'Sentadilla']]) });
    expect(missing).toEqual([]);
    expect(exercises[0]).toMatchObject({ exerciseId: 'e1', exerciseName: 'Sentadilla', plannedSets: 3, plannedReps: '8', loadValue: 75, loadPercent: 75, intensityType: 'rir', intensityValue: 3 });
  });

  it('sin 1RM se queda el % y se avisa', () => {
    const c = base();
    expect(rowsMissingMark(c, new Map())).toHaveLength(1);
    const { exercises, missing } = appearanceExercises(c, 0, { markMap: new Map() });
    expect(missing).toEqual(['e1']);
    expect(exercises[0].loadValue).toBeNull();
    expect(exercises[0].loadPercent).toBe(70);
  });

  it('por RIR no lleva kg y pide anotarlos', () => {
    const c = normalizeCycle({ weeks: 1, perWeek: 1, rows: [{ id: 'r', exerciseId: 'e1', loadType: 'rir', cells: { '1-0': { sets: 3, reps: '8', effort: 'rir', effortValue: 2 } } }] });
    const { exercises } = appearanceExercises(c, 0, {});
    expect(exercises[0].loadValue).toBeNull();
    expect(exercises[0].instructions).toContain('RIR 2');
  });

  it('al reducir semanas se quitan las casillas sobrantes', () => {
    const c = pruneCells({ ...addRule(base(), { type: 'sets', step: 1, scope: 'all' }).cycle, weeks: 2 });
    expect(Object.keys(c.rows[0].cells).every(k => Number(k.split('-')[0]) <= 2)).toBe(true);
  });

  it('varias reglas se aplican en orden y se recalculan al quitar una', () => {
    let c = addRule(base(), { type: 'sets', step: 1, scope: 'all' }, 'r2').cycle;
    c = addRule(c, { type: 'deload', weeks: [3], percent: 50, scope: 'all' }, 'r2').cycle;
    expect(c.rows[1].cells['3-0'].sets).toBe(3); // (3+2)×0,5 = 2,5 → 3
    c = removeRule(c, 'r2', c.rows[1].rules[1].id);
    expect(c.rows[1].cells['3-0'].sets).toBe(5);
  });

  it('una regla con ámbito solo toca esas sesiones', () => {
    const c = addRule(base(), { type: 'sets', step: 1, scope: [0] }, 'r2').cycle;
    expect(c.rows[1].cells['2-0'].sets).toBe(4);
    expect(c.rows[1].cells['2-1'].sets).toBe(3);
  });

  it('una casilla editada a mano deja de seguir las reglas', () => {
    let c = addRule(base(), { type: 'sets', step: 1, scope: 'all' }, 'r2').cycle;
    c = setCellValue(c, 'r2', '2-0', { ...c.rows[1].cells['2-0'], sets: 9 });
    c = addRule(c, { type: 'sets', step: 1, scope: 'all' }, 'r2').cycle;
    expect(c.rows[1].cells['2-0'].sets).toBe(9);
    expect(c.rows[1].cells['3-0'].sets).toBe(7);
  });

  it('copiar a las siguientes no toca las anteriores', () => {
    const c0 = base();
    const src = { ...c0, rows: c0.rows.map(r => (r.id === 'r2' ? { ...r, cells: { ...r.cells, '2-0': { sets: 5, reps: '5' } } } : r)) };
    const c = copyToFollowing(src, 'r2', '2-0');
    expect(c.rows[1].cells['2-1'].sets).toBe(5);
    expect(c.rows[1].cells['4-1'].sets).toBe(5);
    expect(c.rows[1].cells['1-1']).toBeUndefined();
  });

  it('volumen semanal: series y tonelaje; en % pide cliente', () => {
    const c = base();
    expect(weekVolume(c, 1).needsClient).toBe(true);
    const only = { ...c, rows: [c.rows[1]] };
    expect(weekVolume(only, 1)).toMatchObject({ sets: 3, tonnage: 3 * 10 * 40 });
    const mm = buildMarkMap([{ exerciseId: 'e1', value: 100, date: '2026-01-01' }]);
    expect(weekVolume(c, 1, mm).tonnage).toBe(3 * 8 * 70 + 3 * 10 * 40);
  });

  it('los ciclos antiguos (sin reglas) no se recalculan', () => {
    const c = base();
    expect(recomputeCycle(c).rows[0].cells).toEqual(c.rows[0].cells);
  });

  it('seguimiento de cargas marca los ejercicios', () => {
    const c = { ...base(), trackLoads: true };
    expect(appearanceExercises(c, 0, {}).exercises.every(e => e.trackLoads)).toBe(true);
  });
});

describe('Marcas', () => {
  it('la última marca por fecha manda y las anteriores quedan en el historial', () => {
    const map = buildMarkMap([
      { id: 'a', exerciseId: 'e1', value: 100, date: '2026-01-01' },
      { id: 'b', exerciseId: 'e1', value: 110, date: '2026-03-01' },
      { id: 'c', exerciseId: 'e1', value: 105, date: '2026-02-01' }
    ]);
    expect(map.get('e1').latest.value).toBe(110);
    expect(map.get('e1').history.map(m => m.value)).toEqual([105, 100]);
  });

  it('los kg de un % se redondean a 0,5', () => {
    expect(kgFromPercent(77.5, 100)).toBe(77.5);
    expect(kgFromPercent(72, 93)).toBe(67);
    expect(kgFromPercent(70, null)).toBeNull();
  });

  it('un test de 1RM cuenta como marca con origen test', () => {
    expect(isOneRmTest({ name: '1RM Press banca' })).toBe(true);
    expect(isOneRmTest({ name: 'Salto vertical' })).toBe(false);
    const marks = marksFromTests(
      [{ id: 'r1', testDefinitionId: 't1', numericValue: 85, unit: 'kg', performedAt: '2026-10-05T10:00:00.000Z' }],
      [{ id: 't1', name: '1RM Press banca' }],
      [{ id: 'e2', name: 'Press banca' }, { id: 'e9', name: 'Press' }]
    );
    expect(marks).toMatchObject([{ exerciseId: 'e2', value: 85, date: '2026-10-05', source: 'test' }]);
  });
});

describe('semanas nuevas', () => {
  it('al añadir semanas las casillas nuevas siguen las reglas', () => {
    const c = addRule(base(), { type: 'sets', step: 1, scope: 'all' }, 'r2').cycle;
    const mas = recomputeCycle(pruneCells({ ...c, weeks: 6 }));
    expect(mas.rows[1].cells['6-0'].sets).toBe(8);
  });
});
