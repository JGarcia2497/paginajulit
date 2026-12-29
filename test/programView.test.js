import { describe, it, expect } from 'vitest';
import { programWeekOf, templateWeeks, assignedWeeks, daysPerWeek, openingWeek } from '../src/utils/programView';
import { exerciseDose } from '../src/utils/sessionDose';

const program = { durationWeeks: 3, weeks: [
  { weekNumber: 1, name: 'Semana 1', days: [{ dayOffset: 2, workoutId: 'b' }, { dayOffset: 0, workoutId: 'a' }, { dayOffset: 1, restDay: true, workoutId: null }] },
  { weekNumber: 2, name: 'Semana 2', days: [] },
  { weekNumber: 3, name: 'Semana 3', phase: 'descarga', days: [{ dayOffset: 0, workoutId: 'a' }] },
] };
const session = (id, scheduledAt) => ({ id, scheduledAt });

describe('ventana de un programa', () => {
  it('la semana cuenta desde el lunes de la semana de inicio, también con cambio de hora', () => {
    expect(programWeekOf('2026-12-16', '2026-12-14')).toBe(1);
    expect(programWeekOf('2026-12-16', '2026-12-20')).toBe(1);
    expect(programWeekOf('2026-12-16', '2026-12-21')).toBe(2);
    expect(programWeekOf('2027-03-22', '2027-03-29')).toBe(2);
  });
  it('plantilla: días ordenados, sin descansos, y la fase como nombre de la semana', () => {
    const w = templateWeeks(program);
    expect(w[0].days.map(d => d.workoutId)).toEqual(['a', 'b']);
    expect(w.map(x => x.label)).toEqual(['', '', 'descarga']);
    expect(daysPerWeek(w)).toBe(2);
  });
  it('asignado: cada sesión en la semana y día en que está de verdad', () => {
    const w = assignedWeeks(program, '2026-12-14', [session('2', '2026-12-31'), session('1', '2026-12-14')]);
    expect(w.map(x => x.days.map(d => d.key))).toEqual([['1'], [], ['2']]);
    expect(w[2].days[0].dow).toBe(3);
  });
  it('asignado sin plantilla (programa borrado) o movido más allá del final', () => {
    expect(assignedWeeks(null, '2026-12-14', [session('1', '2027-01-05')])).toHaveLength(4);
  });
  it('se abre en la actual; en la 1 si no ha empezado; en la última si acabó', () => {
    expect(openingWeek('2026-12-14', '2026-12-29', 6)).toEqual({ open: 3, current: 3 });
    expect(openingWeek('2027-01-04', '2026-12-29', 6)).toEqual({ open: 1, current: null });
    expect(openingWeek('2026-11-02', '2026-12-29', 3)).toEqual({ open: 3, current: null });
    expect(openingWeek(null, '2026-12-29', 3)).toEqual({ open: 1, current: null });
  });
});

describe('dosis en una línea', () => {
  const block = { type: 'strength', rounds: 4 };
  it('series × reps y carga', () => {
    expect(exerciseDose({ plannedReps: '5', loadValue: 47.5 }, block)).toBe('4 × 5 · 47,5 kg');
    expect(exerciseDose({ plannedReps: '5', loadPercent: 80 }, block)).toBe('4 × 5 · 80 % 1RM');
    expect(exerciseDose({ plannedReps: '8', intensityType: 'rir', intensityValue: 2 }, block)).toBe('4 × 8 · RIR 2');
  });
  it('en un ciclo las series son del ejercicio', () => {
    expect(exerciseDose({ plannedReps: '3', plannedSets: 5, fromCycle: true, loadValue: 100 }, { type: 'cycle', rounds: 1 })).toBe('5 × 3 · 100 kg');
  });
});
