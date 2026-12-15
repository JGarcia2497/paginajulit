import { describe, it, expect } from 'vitest';
import { sessionLoad, weeklyLoad, loadRatio, ratioZone, weekStartKey } from '../src/utils/trainingLoad.js';

const res = (day, rpe, min, extra = {}) => ({ status: 'submitted', performedAt: `${day}T10:00:00`, feedbackRpe: rpe, durationMinutes: min, ...extra });

describe('Carga de entrenamiento', () => {
  it('carga = RPE × minutos', () => {
    expect(sessionLoad({ feedbackRpe: 7, durationMinutes: 60 })).toBe(420);
    expect(sessionLoad({ feedbackRpe: 7 })).toBeNull();
    expect(sessionLoad({ durationMinutes: 40 })).toBeNull();
  });
  it('semana de lunes a domingo', () => {
    expect(weekStartKey('2026-12-13')).toBe('2026-12-07'); // domingo
    expect(weekStartKey('2026-12-14')).toBe('2026-12-14'); // lunes
  });
  it('suma por semana y deja a 0 las vacías', () => {
    const w = weeklyLoad([res('2026-12-08', 5, 60), res('2026-12-10', 6, 50), res('2026-12-15', 4, 30)], '2026-12-16', 3);
    expect(w.map(x => x.weekKey)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
    expect(w.map(x => x.load)).toEqual([0, 600, 120]);
    expect(w[1].sessions).toBe(2);
  });
  it('ignora sesiones no enviadas o sin datos', () => {
    const w = weeklyLoad([res('2026-12-08', 5, 60, { status: 'draft' }), res('2026-12-08', null, 60)], '2026-12-09', 1);
    expect(w[0].load).toBe(0);
  });
  it('ratio de la última semana completa contra la media de las 4 anteriores', () => {
    const list = [
      res('2026-11-10', 5, 100), res('2026-11-17', 5, 100), res('2026-11-24', 5, 100), res('2026-12-01', 5, 100), // 500 cada una
      res('2026-12-08', 5, 160), // 800 → ratio 1,6
    ];
    const r = loadRatio(list, '2026-12-16');
    expect(r.weekKey).toBe('2026-12-07');
    expect(r.ratio).toBeCloseTo(1.6);
    expect(ratioZone(r.ratio)).toBe('alert');
  });
  it('sin base suficiente no hay ratio', () => {
    expect(loadRatio([res('2026-12-08', 5, 60)], '2026-12-16')).toBeNull();
  });
  it('zonas', () => {
    expect(ratioZone(0.7)).toBe('low');
    expect(ratioZone(1)).toBe('ok');
    expect(ratioZone(1.4)).toBe('high');
    expect(ratioZone(1.6)).toBe('alert');
  });
});
