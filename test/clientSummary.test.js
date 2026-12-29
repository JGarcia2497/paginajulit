import { describe, it, expect } from 'vitest';
import { clientSessionEvents, adherence30, nextSession, meanRpe, tonnageWeeks, activityWeeks, currentProgram, lastTests } from '../src/utils/clientSummary.js';

const HOY = '2026-12-16'; // miércoles
const ev = (date, state, extra = {}) => ({ type: 'workout', date, state, title: 'S', ...extra });

describe('Resumen del cliente', () => {
  it('adherencia de 30 días: hechas / (hechas + perdidas)', () => {
    const events = [ev('2026-12-10', 'completed'), ev('2026-12-08', 'completed'), ev('2026-12-05', 'missed'), ev('2026-12-04', 'cancelled'), ev('2026-10-01', 'completed'), ev('2026-12-20', 'scheduled')];
    expect(adherence30(events, HOY)).toEqual({ done: 2, total: 3, pct: 67 });
    expect(adherence30([], HOY)).toBeNull();
  });

  it('sesiones de la ficha: asignadas y libres, con su estado', () => {
    const events = clientSessionEvents(
      [{ scheduledAt: '2026-12-10', status: 'completed' }, { scheduledAt: '2026-12-12', status: 'pending' }, { scheduledAt: '2026-12-18', status: 'pending', plannedSnapshot: { name: 'Fuerza' } }, { status: 'pending' }],
      [{ status: 'submitted', performedAt: '2026-12-11T10:00:00', freeSessionTitle: 'Bici' }, { status: 'draft', createdAt: '2026-12-11T10:00:00' }, { status: 'submitted', assignmentId: 'a', performedAt: '2026-12-10T10:00:00' }],
      HOY);
    expect(events.map(e => e.state)).toEqual(['completed', 'missed', 'scheduled', 'completed']);
    expect(adherence30(events, HOY)).toEqual({ done: 2, total: 3, pct: 67 });
    expect(nextSession(events, HOY)).toMatchObject({ date: '2026-12-18', title: 'Fuerza' });
  });

  it('próxima sesión y RPE medio de las últimas 5', () => {
    expect(nextSession([ev('2026-12-20', 'scheduled', { title: 'B' }), ev('2026-12-18', 'scheduled', { title: 'A' })], HOY).title).toBe('A');
    const events = [1, 2, 3, 4, 5, 6].map(i => ev(`2026-12-0${i}`, 'completed', { rpe: i === 1 ? 10 : 6 }));
    expect(meanRpe(events)).toEqual({ value: 6, count: 5 }); // la del día 1 (RPE 10) queda fuera
    expect(meanRpe([ev('2026-12-01', 'scheduled')])).toBeNull();
  });

  it('tonelaje semanal de 12 semanas', () => {
    const r = (day, sets) => ({ status: 'submitted', performedAt: `${day}T10:00:00`, loggedBlocks: [{ exercises: [{ sets }] }] });
    const w = tonnageWeeks([r('2026-12-15', [{ loadLogged: 100, repsLogged: 5 }, { loadLogged: 100, repsLogged: 5 }]), r('2026-12-08', [{ loadLogged: 50, repsLogged: 10 }]), r('2025-01-01', [{ loadLogged: 9, repsLogged: 9 }])], HOY);
    expect(w).toHaveLength(12);
    expect(w[11]).toEqual({ weekKey: '2026-12-14', tonnage: 1000 });
    expect(w[10].tonnage).toBe(500);
    expect(w[0].tonnage).toBe(0);
  });

  it('actividad: 16 semanas con su estado', () => {
    const weeks = activityWeeks([ev('2026-12-10', 'completed'), ev('2026-12-01', 'missed'), ev('2026-12-01', 'completed'), ev('2026-12-17', 'scheduled'), ev('2026-12-30', 'scheduled')], HOY);
    expect(weeks).toHaveLength(16);
    expect(weeks.filter(w => w.current)).toHaveLength(1);
    const by = (k) => weeks.find(w => w.weekKey === k).status;
    expect(by('2026-12-07')).toBe('done');
    expect(by('2026-11-30')).toBe('missed');
    expect(by('2026-12-14')).toBe('scheduled');
    expect(by('2026-12-28')).toBe('scheduled');
    expect(by('2026-11-23')).toBe('none');
    expect(weeks[15].weekKey).toBe('2027-01-04');
  });

  it('programa actual: semana X de N', () => {
    const p = currentProgram([{ status: 'active', programId: 'p', startDate: '2026-11-16', progressPercentage: 50 }], [{ id: 'p', name: 'Fuerza', durationWeeks: 8 }], HOY);
    expect(p).toEqual({ name: 'Fuerza', week: 5, weeks: 8, pct: 50 });
    expect(currentProgram([], [], HOY)).toBeNull();
  });

  it('últimos tests: mejora o empeora según la dirección del test', () => {
    const defs = [{ id: 'a', name: 'CMJ', comparisonDirection: 'higher' }, { id: 'b', name: '30 m', comparisonDirection: 'lower' }];
    const res = [
      { id: 1, testDefinitionId: 'a', numericValue: 30, performedAt: '2026-11-01T10:00:00' },
      { id: 2, testDefinitionId: 'a', numericValue: 33, performedAt: '2026-12-01T10:00:00' },
      { id: 3, testDefinitionId: 'b', numericValue: 4.5, performedAt: '2026-11-01T10:00:00' },
      { id: 4, testDefinitionId: 'b', numericValue: 4.7, performedAt: '2026-12-02T10:00:00' },
    ];
    const rows = lastTests(defs, res);
    expect(rows.find(r => r.id === 'a')).toMatchObject({ current: 33, previous: 30, change: 3, better: 'mejora' });
    expect(rows.find(r => r.id === 'b')).toMatchObject({ better: 'empeora' });
  });
});
