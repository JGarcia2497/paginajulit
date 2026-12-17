import { describe, it, expect } from 'vitest';
import { adherenceStreak, weeklyE1rm, recentRecords } from '../src/utils/clientSummary';

// 2026-12-16 es miércoles: la semana anterior empieza el lunes 2026-12-07.
const today = '2026-12-16';
const ev = (date, state) => ({ type: 'workout', date, state });

describe('Seguimiento: cifras nuevas', () => {
  it('cuenta la racha de semanas completas con 80 % o más', () => {
    const events = [
      ev('2026-12-08', 'completed'), ev('2026-12-10', 'completed'),            // 100 %
      ev('2026-11-30', 'completed'), ev('2026-12-02', 'completed'), ev('2026-12-03', 'completed'), ev('2026-12-04', 'completed'), ev('2026-12-05', 'missed'), // 80 %
      ev('2026-11-24', 'completed'), ev('2026-11-25', 'missed'),               // 50 %: corta
      ev('2026-11-17', 'completed'),
    ];
    expect(adherenceStreak(events, today)).toBe(2);
  });
  it('una semana sin sesiones no corta la racha', () => {
    expect(adherenceStreak([ev('2026-12-08', 'completed'), ev('2026-11-24', 'completed')], today)).toBe(2);
  });
  it('1RM semanal: el mejor de cada semana y huecos a null', () => {
    const w = weeklyE1rm([{ date: '2026-12-08', e1rm: 100 }, { date: '2026-12-10', e1rm: 104 }], today, 3);
    expect(w.map(x => x.value)).toEqual([null, 104, null]);
  });
  it('récords recientes: solo las últimas 8 semanas', () => {
    const r = recentRecords([
      { exerciseId: 'a', exerciseName: 'Sentadilla', value: 120, date: '2026-12-01' },
      { exerciseId: 'a', exerciseName: 'Sentadilla', value: 110, date: '2026-11-20' },
      { exerciseId: 'b', exerciseName: 'Press', value: 90, date: '2026-08-01' },
    ], today);
    expect(r).toEqual([{ exerciseId: 'a', name: 'Sentadilla', value: 120, date: '2026-12-01' }]);
  });
});
