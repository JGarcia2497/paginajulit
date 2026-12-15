import { describe, it, expect } from 'vitest';
import { epley, setEstimate, zoneOf, buildSessions, weeklySummary, recordsByReps, summaryNumbers, inPeriod, exercisesWithData, bestEstimate, sessionsToCsv, teamRow } from '../src/utils/loadAnalytics.js';

const set = (loadLogged, repsLogged, rirLogged = null) => ({ loadLogged, repsLogged, rirLogged, completed: true });
const res = (id, day, sets, exerciseId = 'sq') => ({
  id, status: 'submitted', performedAt: `${day}T10:00:00`,
  loggedBlocks: [{ blockId: 'b', exercises: [{ exerciseId, exerciseName: 'Sentadilla', sets }] }]
});

describe('1RM estimado (Epley)', () => {
  it('Epley con repeticiones posibles = hechas + RIR', () => {
    expect(epley(100, 5)).toBeCloseTo(116.67, 1);
    expect(setEstimate({ load: 100, reps: 5, rir: 2 }).e1rm).toBeCloseTo(100 * (1 + 7 / 30), 5);
    expect(setEstimate({ load: 100, reps: 5, rir: 2 }).reliable).toBe(true);
  });
  it('sin RIR usa las hechas y es menos fiable', () => {
    const e = setEstimate({ load: 100, reps: 5, rir: null });
    expect(e.e1rm).toBeCloseTo(116.67, 1);
    expect(e.reliable).toBe(false);
  });
  it('una repetición al fallo es la propia carga', () => {
    expect(setEstimate({ load: 140, reps: 1, rir: 0 }).e1rm).toBe(140);
  });
  it('más de 12 repeticiones posibles no se estima', () => {
    expect(setEstimate({ load: 40, reps: 10, rir: 3 })).toBeNull();
    expect(setEstimate({ load: 40, reps: 12, rir: 0 })).not.toBeNull();
    expect(setEstimate({ load: 0, reps: 5, rir: 1 })).toBeNull();
  });
  it('zonas de intensidad', () => {
    expect(zoneOf(60).id).toBe('z1');
    expect(zoneOf(70).id).toBe('z2');
    expect(zoneOf(85).id).toBe('z3');
    expect(zoneOf(95).id).toBe('z4');
  });
});

describe('Sesiones de un ejercicio', () => {
  it('suma tonelaje, series efectivas, RIR y 1RM; usa la Marca para el %', () => {
    const [s] = buildSessions([res('r1', '2026-12-01', [set(100, 5, 2), set(100, 5, 3), set(90, 8, 4)])], 'sq', { markOneRm: 125 });
    expect(s.sets).toBe(3);
    expect(s.effectiveSets).toBe(2); // RIR 4 no cuenta
    expect(s.reps).toBe(18);
    expect(s.tonnage).toBe(100 * 5 + 100 * 5 + 90 * 8);
    expect(s.maxLoad).toBe(100);
    expect(s.meanRir).toBe(3);
    expect(s.refOneRm).toBe(125);
    expect(s.meanPct).toBeCloseTo(((80 + 80 + 72) / 3), 0);
    expect(s.zones).toEqual({ z1: 0, z2: 8, z3: 10, z4: 0 }) // 80 % entra en 80–90;
  });
  it('sin Marca, la referencia es el mejor estimado de las 6 semanas anteriores', () => {
    const list = buildSessions([
      res('r1', '2026-11-03', [set(100, 5, 2)]),
      res('r2', '2026-12-01', [set(100, 5, 2)]),
      res('r3', '2026-12-08', [set(80, 5, 2)])
    ], 'sq');
    expect(list[0].refOneRm).toBeNull();
    expect(list[0].meanPct).toBeNull();
    expect(list[1].refOneRm).toBeCloseTo(100 * (1 + 7 / 30), 1); // r1 está a 28 días
    expect(list[2].meanPct).toBeCloseTo((80 / 123.3) * 100, 0);
  });
  it('una sesión de hace más de 6 semanas ya no sirve de referencia', () => {
    const list = buildSessions([res('r1', '2026-10-01', [set(100, 5, 2)]), res('r2', '2026-12-01', [set(100, 5, 2)])], 'sq');
    expect(list[1].refOneRm).toBeNull();
  });
  it('los resultados antiguos sin RIR cuentan para tonelaje y 1RM', () => {
    const [s] = buildSessions([res('r1', '2026-12-01', [set(100, 5)])], 'sq');
    expect(s.tonnage).toBe(500);
    expect(s.e1rm).toBeCloseTo(116.7, 1);
    expect(s.e1rmReliable).toBe(false);
    expect(s.effectiveSets).toBe(0);
    expect(s.meanRir).toBeNull();
  });
  it('ignora otros ejercicios, series vacías y sesiones sin enviar', () => {
    const list = buildSessions([
      res('r1', '2026-12-01', [set(100, 5, 2), { loadLogged: null, repsLogged: 5 }]),
      res('r2', '2026-12-02', [set(50, 5, 2)], 'otro'),
      { ...res('r3', '2026-12-03', [set(100, 5, 2)]), status: 'in_progress' }
    ], 'sq');
    expect(list).toHaveLength(1);
    expect(list[0].sets).toBe(1);
  });
});

describe('Semanas, periodo, récords y cifras', () => {
  const results = [
    res('r1', '2026-11-30', [set(100, 5, 2), set(100, 5, 2)]), // sem 30 nov
    res('r2', '2026-12-03', [set(105, 3, 1)]),
    res('r3', '2026-12-09', [set(110, 3, 1), set(60, 10, 3)]) // sem 7 dic
  ];
  const sessions = buildSessions(results, 'sq', { markOneRm: 130 });
  it('agrupa por semana de lunes a domingo', () => {
    const w = weeklySummary(sessions);
    expect(w.map(x => x.weekKey)).toEqual(['2026-11-30', '2026-12-07']);
    expect(w[0].sessions).toBe(2);
    expect(w[0].tonnage).toBe(1000 + 315);
    expect(w[1].zones.z1 + w[1].zones.z2 + w[1].zones.z3 + w[1].zones.z4).toBe(13);
  });
  it('periodo en semanas', () => {
    expect(inPeriod(sessions, '4', '2026-12-16')).toHaveLength(3);
    expect(inPeriod(sessions, '1', '2026-12-16')).toHaveLength(1);
    expect(inPeriod(sessions, 'all', '2026-12-16')).toHaveLength(3);
  });
  it('récords: mayor carga con al menos n repeticiones', () => {
    const r = recordsByReps(sessions);
    expect(r.find(x => x.target === 1).load).toBe(110);
    expect(r.find(x => x.target === 3).load).toBe(110);
    expect(r.find(x => x.target === 5).load).toBe(100);
    expect(r.find(x => x.target === 8).load).toBe(60);
    expect(r.find(x => x.target === 10).load).toBe(60);
  });
  it('cifras de resumen', () => {
    const n = summaryNumbers(sessions, '2026-12-16');
    expect(n.e1rm).toBe(sessions[2].e1rm);
    expect(n.e1rmChange).toBeCloseTo(sessions[2].e1rm - sessions[0].e1rm, 1);
    expect(n.lastWeekTonnage).toBe(930); // última semana completa (7 dic); la en curso (14 dic) no cuenta
    expect(n.meanRir).toBeCloseTo((2 + 2 + 1 + 1 + 3) / 5, 1);
    expect(bestEstimate(sessions).e1rm).toBe(Math.max(...sessions.map(s => s.e1rm)));
  });
  it('lista los ejercicios con datos y exporta CSV', () => {
    expect(exercisesWithData(results)).toEqual([{ exerciseId: 'sq', name: 'Sentadilla', sessions: 3 }]);
    const csv = sessionsToCsv(sessions, 'Sentadilla');
    expect(csv.split('\n')).toHaveLength(4);
    expect(csv.split('\n')[1].startsWith('Sentadilla;2026-11-30;2;2;10;1000;100;100;')).toBe(true);
  });
});

describe('Vista del equipo', () => {
  const sessions = buildSessions([
    res('a', '2026-11-20', [set(100, 5, 2)]),
    res('b', '2026-12-03', [set(100, 5, 2)]),
    res('c', '2026-12-10', [set(110, 5, 2)])
  ], 'sq');
  it('1RM actual, cambio en 4 semanas, tonelaje medio, RIR y miniatura', () => {
    const r = teamRow(sessions, '2026-12-16');
    expect(r.e1rm).toBe(sessions[2].e1rm);
    expect(r.change).toBeCloseTo(sessions[2].e1rm - sessions[1].e1rm, 1); // 20 nov queda fuera de las 4 semanas
    expect(r.meanTonnage).toBe(Math.round((500 + 500 + 550) / 3));
    expect(r.meanRir).toBe(2);
    expect(r.lastDate).toBe('2026-12-10');
    expect(r.spark).toHaveLength(12);
    expect(r.spark[11]).toBeNull(); // semana en curso sin sesión
    expect(r.spark[10]).toBe(sessions[2].e1rm);
  });
  it('sin sesiones recientes no hay cambio', () => {
    expect(teamRow(sessions, '2027-03-01').change).toBeNull();
    expect(teamRow([], '2026-12-16').e1rm).toBeNull();
  });
});
