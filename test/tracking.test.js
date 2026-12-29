import { describe, it, expect } from 'vitest';
import { buildTrackingRows, changeText, fmtTime, oneRmFromSet, parseTime, pointText, rowKeyFor, setText, shortDay, weightPointsOf } from '../src/utils/tracking.js';

const mark = (id, exerciseId, value, date, extra = {}) => ({ id, exerciseId, exerciseName: exerciseId === 'sq' ? 'Sentadilla' : 'Press banca', value, date, source: 'coach', createdAt: `${date}T10:00:00Z`, ...extra });
const defs = [
  { id: 'cmj', name: 'CMJ', defaultUnit: 'cm', valueType: 'number', comparisonDirection: 'higher' },
  { id: 'sprint', name: 'Sprint 10 m', defaultUnit: 's', valueType: 'number', comparisonDirection: 'lower' },
  { id: 'mov', name: 'Movilidad', valueType: 'boolean' },
  { id: 'rm', name: '1RM Sentadilla', defaultUnit: 'kg', valueType: 'number' },
];
const res = (id, def, numericValue, date, extra = {}) => ({ id, testDefinitionId: def, numericValue, performedAt: `${date}T12:00:00`, ...extra });

describe('Tarjeta Seguimiento', () => {
  it('1RM de una serie: con RIR, sin RIR, con una repetición y con más de 12', () => {
    expect(oneRmFromSet({ load: 100, reps: 5, rir: 2 })).toBe(123.3);
    expect(oneRmFromSet({ load: 100, reps: 5 })).toBe(116.7);
    expect(oneRmFromSet({ load: 112.5, reps: 1 })).toBe(112.5);
    expect(oneRmFromSet({ load: 60, reps: 11, rir: 2 })).toBeNull();
    expect(oneRmFromSet({ load: null, reps: 5 })).toBeNull();
  });

  it('una fila por ejercicio, test y peso; lo más reciente primero', () => {
    const rows = buildTrackingRows({
      marks: [mark('a', 'sq', 100, '2026-10-01'), mark('b', 'sq', 127.5, '2026-12-20', { load: 112.5, reps: 4 }), mark('c', 'bp', 80, '2026-11-01')],
      testResults: [res('r1', 'sprint', 1.9, '2026-10-01'), res('r2', 'sprint', 1.82, '2026-12-01'), res('r3', 'cmj', 34, '2026-12-22'), res('r4', 'mov', null, '2026-09-01', { booleanValue: true })],
      definitions: defs, bodyWeights: [{ id: 'w', value: 80, date: '2026-11-15' }],
    });
    expect(rows.map(r => r.key)).toEqual(['t:cmj', 'f:sq', 't:sprint', 'p', 'f:bp', 't:mov']);
    const sq = rows[1];
    expect([sq.change, sq.tone, sq.last.detail, pointText(sq, sq.last)]).toEqual([27.5, 'up', '112,5 kg × 4', '127,5 kg']);
    expect([rows[2].change, rows[2].tone]).toEqual([-0.08, 'up']); // en un sprint, bajar es mejorar
    expect([rows[0].change, rows[3].tone]).toEqual([null, 'flat']);
    expect(pointText(rows[5], rows[5].last)).toBe('Pasa');
  });

  it('un test de 1RM sale solo en su ejercicio y se edita como test', () => {
    const r = res('r9', 'rm', 120, '2026-12-01');
    const rows = buildTrackingRows({ marks: [mark('test-r9', 'sq', 120, '2026-12-01', { source: 'test' })], testResults: [r], definitions: defs });
    expect(rows).toHaveLength(1);
    expect(rows[0].points[0].edit).toEqual({ type: 'test', item: r });
    expect(rowKeyFor(rows, { definitionId: 'rm' })).toBe('f:sq');
  });

  it('lo que viene de una valoración o un check-in se ve, pero no se edita aquí', () => {
    const assessments = [{ id: 'v', status: 'saved', date: '2026-10-01', sections: { personal: { weight: '82,5 kg' } }, quant: [{ testDefinitionId: 'cmj', resultId: 'r3' }] }];
    const rows = buildTrackingRows({ assessments, checkins: [{ id: 'c', weekKey: '2026-10-11', weight: 82 }], bodyWeights: [{ id: 'w', value: 81, date: '2026-10-20' }], testResults: [res('r3', 'cmj', 34, '2026-10-01')], definitions: defs, profileWeight: 90 });
    const peso = rows.find(r => r.kind === 'peso');
    expect(peso.points.map(p => [p.value, p.source, p.editable])).toEqual([[82.5, 'assessment', false], [82, 'checkin', false], [81, 'manual', true]]);
    expect(rows.find(r => r.kind === 'test').points[0].editable).toBe(false);
  });

  it('sin ningún peso con fecha se enseña el de la ficha; sin nada, ninguna fila', () => {
    expect(buildTrackingRows({ profileWeight: '78' })[0].last).toMatchObject({ value: 78, date: '', source: 'profile', editable: false });
    expect(buildTrackingRows({})).toEqual([]);
    expect(weightPointsOf({})).toEqual([]);
  });

  it('textos: serie, fechas, cambios y tiempos', () => {
    expect(setText({ load: 100, reps: 5, rir: 0 }, { withRir: true })).toBe('100 kg × 5 · RIR 0');
    expect(setText({ value: 100 })).toBe('');
    expect([shortDay('2026-12-22', '2026-12-29'), shortDay('2025-01-03', '2026-12-29')]).toEqual(['22 dic', '3 ene 2025']);
    expect([changeText(2.5), changeText(-0.08), changeText(0)]).toEqual(['+2,5', '−0,08', '0']);
    expect([parseTime('1:05,3'), parseTime('58,2'), parseTime('uno')]).toEqual([65.3, 58.2, null]);
    expect([fmtTime(65.3), fmtTime(58.2), fmtTime(120)]).toEqual(['1:05,3 min', '58,2 s', '2:00 min']);
  });
});
