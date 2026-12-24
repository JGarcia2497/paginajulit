import { describe, it, expect } from 'vitest';
import { buildTimeline, latestPerType, appendStateLog } from '../src/utils/timeline.js';

const base = {
  client: { createdAt: '2026-01-10T09:00:00.000Z', clientStateLog: [{ date: '2026-06-01', state: 'paused' }, { date: '2026-07-01', state: 'active' }] },
  programAssignments: [{ id: 'pa1', programId: 'p1', startDate: '2026-02-02', status: 'completed' }, { id: 'pa2', programId: 'p1', startDate: '2026-12-21', status: 'active' }],
  programs: [{ id: 'p1', name: 'Fuerza base', durationWeeks: 4 }],
  assessments: [{ id: 'a1', status: 'saved', date: '2026-03-01', savedAt: '2026-03-01T10:00:00.000Z', sections: {} }, { id: 'a2', status: 'draft', date: '2026-04-01', sections: {} }],
  definitions: [{ id: 't1', name: 'CMJ', defaultUnit: 'cm' }],
  testResults: [{ id: 'r1', testDefinitionId: 't1', numericValue: 38.5, performedAt: '2026-05-05T10:00:00' }],
  marks: [
    { id: 'm1', exerciseId: 'e1', exerciseName: 'Sentadilla', value: 100, date: '2026-02-10' },
    { id: 'm2', exerciseId: 'e1', exerciseName: 'Sentadilla', value: 90, date: '2026-03-10' },
    { id: 'm3', exerciseId: 'e1', exerciseName: 'Sentadilla', value: 110, date: '2026-04-10' },
    { id: 'm4', exerciseId: 'e2', exerciseName: 'Press', value: 80, date: '2026-04-11', source: 'test' },
  ],
  results: [{ id: 'w1', performedAt: '2026-08-01T10:00:00', discomfortReported: true, discomfortArea: 'rodilla', discomfortSide: 'right', discomfortIntensity: 6 }, { id: 'w2', performedAt: '2026-08-02T10:00:00' }],
  goals: [{ id: 'g1', title: '1RM Sentadilla', status: 'achieved', achievedAt: '2026-09-09' }, { id: 'g2', title: 'Otro', status: 'active' }],
  todayKey: '2026-12-24',
};

describe('Línea de tiempo', () => {
  const items = buildTimeline(base);
  const of = (type) => items.filter(i => i.type === type);

  it('sale ordenada del más reciente al más antiguo', () => {
    const dates = items.map(i => i.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });
  it('alta, estados, valoraciones guardadas, test, molestia y objetivo conseguido', () => {
    expect(of('alta').map(i => i.date)).toEqual(['2026-01-10']);
    expect(of('estado').map(i => i.text).sort()).toEqual(['Pasa a En pausa', 'Vuelve a estar Activo']);
    expect(of('valoracion').map(i => i.id)).toEqual(['valoracion-a1']);
    expect(of('test')[0].text).toBe('CMJ: 38,5 cm');
    expect(of('molestia')).toHaveLength(1);
    expect(of('molestia')[0].text).toBe('Molestia · Rodilla · derecho · 6/10');
    expect(of('objetivo').map(i => i.text)).toEqual(['Objetivo conseguido · 1RM Sentadilla']);
  });
  it('programa: inicio siempre y fin solo si ya pasó', () => {
    const ps = of('programa').map(i => i.text);
    expect(ps).toContain('Empieza el programa «Fuerza base»');
    expect(ps.filter(t => t.startsWith('Termina'))).toHaveLength(1);
    expect(of('programa').find(i => i.id === 'programa-pa1-fin').date).toBe('2026-03-01');
  });
  it('marcas: récord solo si supera las anteriores y las de test no se repiten', () => {
    const m = of('marca').sort((a, b) => a.date.localeCompare(b.date)).map(i => i.text);
    expect(m).toEqual(['Nuevo récord · Sentadilla 100 kg', 'Nueva marca · Sentadilla 90 kg', 'Nuevo récord · Sentadilla 110 kg']);
  });
  it('los 8 últimos de cada tipo', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, testDefinitionId: 't1', numericValue: i, performedAt: `2026-0${(i % 9) + 1}-01T10:00:00` }));
    const all = buildTimeline({ ...base, testResults: many });
    expect(latestPerType(all, 8).filter(i => i.type === 'test')).toHaveLength(8);
  });
  it('apunta los cambios de estado, con un máximo', () => {
    expect(appendStateLog(undefined, 'paused', '2026-12-24')).toEqual([{ date: '2026-12-24', state: 'paused' }]);
    expect(appendStateLog(Array.from({ length: 200 }, () => ({ date: 'x', state: 'left' })), 'active', '2026-12-24')).toHaveLength(200);
  });
});
