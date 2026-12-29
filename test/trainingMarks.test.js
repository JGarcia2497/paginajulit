import { describe, it, expect, vi, beforeEach } from 'vitest';
import { bestSets, buildMarkMap, effectiveMarks, linkedMarkId, oneRmOf, recordProposals } from '../src/utils/marks.js';
import { resolveTrackLoads } from '../src/utils/loadTracking.js';
import { buildTrackingRows } from '../src/utils/tracking.js';

const set = (loadLogged, repsLogged, rirLogged = null) => ({ loadLogged, repsLogged, rirLogged });
const session = (id, day, sets, { isTest = false, status = 'submitted', ex = 'sq' } = {}) => ({
  id, status, performedAt: `2026-12-${day}T18:00:00`,
  loggedBlocks: [{ exercises: [{ exerciseId: ex, exerciseName: 'Sentadilla', ...(isTest ? { isTest: true } : {}), sets }] }],
});
const mark = (id, value, day, extra = {}) => ({ id, exerciseId: 'sq', exerciseName: 'Sentadilla', value, date: `2026-12-${day}`, source: 'coach', createdAt: `2026-12-${day}T09:00:00Z`, ...extra });
// Lo que guarda el entrenador sobre un entrenamiento: registro ligado a él.
const linked = (resultId, value, day, extra = {}) => mark(linkedMarkId(resultId, 'sq'), value, day, { source: 'record', resultId, dismissed: false, updatedAt: `2026-12-${day}T20:00:00`, ...extra });
const propose = (results, saved) => recordProposals({ results, saved, marks: effectiveMarks(saved, results) });

describe('Mejor serie de una sesión', () => {
  it('con y sin RIR: el RIR suma repeticiones posibles', () => {
    expect(bestSets([session('a', '10', [set(100, 5, 2), set(100, 5)])])[0]).toMatchObject({ value: 123.3, load: 100, reps: 5, rir: 2 });
    expect(bestSets([session('a', '10', [set(100, 5)])])[0]).toMatchObject({ value: 116.7, rir: null });
    expect(bestSets([session('a', '10', [set(120, 1, 0)])])[0].value).toBe(120);
  });

  it('más de 12 repeticiones (contando el RIR) no cuenta', () => {
    expect(bestSets([session('a', '10', [set(80, 13), set(80, 10, 3)])])).toEqual([]);
    expect(bestSets([session('a', '10', [set(80, 13), set(60, 10, 2)])])[0]).toMatchObject({ load: 60, value: 84 });
  });

  it('series sin kilos o sin repeticiones y resultados sin enviar no cuentan', () => {
    expect(bestSets([session('a', '10', [set(null, 5), set(100, null)]), session('b', '10', [set(100, 5)], { status: 'draft' })])).toEqual([]);
  });
});

describe('Día de test', () => {
  it('su mejor serie es la marca de ese día aunque sea más baja que la anterior', () => {
    const results = [session('t', '20', [set(100, 3, 1), set(105, 1, 0)], { isTest: true })];
    const marks = effectiveMarks([mark('m', 130, '01')], results);
    expect(marks.find(m => m.source === 'test_day')).toMatchObject({ id: 't_sq', value: 113.3, date: '2026-12-20', load: 100, reps: 3, rir: 1, resultId: 't' });
    expect(oneRmOf(buildMarkMap(marks), 'sq')).toBe(113.3);
    expect(propose(results, [mark('m', 130, '01')]).size).toBe(0); // no se propone: ya es la marca
  });

  it('la corrección del entrenador manda y la marca no sale dos veces', () => {
    const results = [session('t', '20', [set(100, 3, 1)], { isTest: true })];
    const marks = effectiveMarks([linked('t', 110, '20', { source: 'test_day' })], results);
    expect(marks.map(m => m.value)).toEqual([110]);
  });

  it('descartada por el entrenador, desaparece y no vuelve', () => {
    const results = [session('t', '20', [set(100, 3, 1)], { isTest: true })];
    const saved = [linked('t', 113.3, '20', { source: 'test_day', dismissed: true })];
    expect(effectiveMarks(saved, results)).toEqual([]);
    expect(propose(results, saved).size).toBe(0);
  });

  it('sesión reabierta: ni la marca calculada ni la corregida cuentan hasta volver a enviarla', () => {
    const open = [session('t', '20', [set(100, 3, 1)], { isTest: true, status: 'draft' })];
    expect(effectiveMarks([mark('m', 90, '01')], open).map(m => m.id)).toEqual(['m']);
    expect(effectiveMarks([mark('m', 90, '01'), linked('t', 110, '20', { source: 'test_day' })], open).map(m => m.id)).toEqual(['m']);
    const again = [session('t', '20', [set(110, 3, 1)], { isTest: true })];
    expect(effectiveMarks([mark('m', 90, '01')], again).map(m => m.value)).toEqual([90, 124.7]);
  });

  it('pide siempre kilos, repeticiones y RIR', () => {
    expect(resolveTrackLoads({ isTest: true, trackLoads: false }, { trackLoads: false })).toBe(true);
    expect(resolveTrackLoads({ isTest: true, kind: 'cardio' }, {})).toBe(false);
  });
});

describe('Posible récord', () => {
  it('se propone desde 1 kg por encima de la mejor marca, y solo la mejor serie', () => {
    const results = [session('a', '10', [set(100, 1, 0)]), session('b', '12', [set(102, 1, 0)]), session('c', '14', [set(101.5, 1, 0)])];
    expect(propose(results, [mark('m', 101, '01')]).get('sq')).toMatchObject({ resultId: 'b', value: 102, first: false });
    expect(propose(results, [mark('m', 101.1, '01')]).size).toBe(0);
  });

  it('se compara con la mejor marca, no con la última', () => {
    const results = [session('a', '20', [set(105, 1, 0)])];
    expect(propose(results, [mark('m1', 110, '01'), mark('m2', 100, '10')]).size).toBe(0);
  });

  it('sin marca previa se propone como primera marca', () => {
    expect(propose([session('a', '10', [set(80, 5)])], []).get('sq')).toMatchObject({ value: 93.3, first: true });
  });

  it('aceptado: es la marca, con su serie, y no se vuelve a proponer', () => {
    const results = [session('a', '10', [set(110, 1, 0)])];
    const saved = [mark('m', 100, '01'), linked('a', 110, '10')];
    const marks = effectiveMarks(saved, results);
    expect(oneRmOf(buildMarkMap(marks), 'sq')).toBe(110);
    expect(marks).toHaveLength(2);
    expect(propose(results, saved).size).toBe(0);
  });

  it('descartado: no vuelve, ni él ni otro anterior; uno posterior sí', () => {
    const results = [session('a', '10', [set(110, 1, 0)]), session('b', '12', [set(108, 1, 0)])];
    const saved = [mark('m', 100, '01'), linked('a', 110, '10', { dismissed: true, updatedAt: '2026-12-13T10:00:00' })];
    expect(oneRmOf(buildMarkMap(effectiveMarks(saved, results)), 'sq')).toBe(100);
    expect(propose(results, saved).size).toBe(0);
    expect(propose([...results, session('c', '15', [set(107, 1, 0)])], saved).get('sq')).toMatchObject({ resultId: 'c', value: 107 });
  });

  it('en la tarjeta sale en la línea de su ejercicio, o en una nueva si no tenía marcas', () => {
    const proposals = new Map([['sq', { exerciseId: 'sq', value: 110, date: '2026-12-10' }], ['bp', { exerciseId: 'bp', exerciseName: 'Press', value: 60, date: '2026-12-12', first: true }]]);
    const rows = buildTrackingRows({ marks: [mark('m', 100, '01')], proposals });
    expect(rows.map(r => [r.name, r.points.length, r.proposal.value])).toEqual([['Press', 0, 60], ['Sentadilla', 1, 110]]);
  });
});

/* Reabrir una sesión: se quita su resultado y lo aceptado de ella deja de contar. */
const store = vi.hoisted(() => ({ docs: {}, writes: [], deletes: [] }));
vi.mock('../src/services/firestoreService.js', () => ({
  firestoreService: {
    getDocument: async (c, id) => store.docs[c]?.find(d => d.id === id) || null,
    getDocumentsByQuery: async (c, filters) => (store.docs[c] || []).filter(d => filters.every(f => d[f.field] === f.value)),
    setDocument: async (c, id, data) => { store.writes.push([c, id, data]); },
    deleteDocument: async (c, id) => { store.deletes.push([c, id]); },
  },
}));
vi.mock('../src/services/session.js', () => ({ sessionService: { getOrgId: () => 'org', getUserId: () => 'coach', getRole: () => 'coach', getClientId: () => null } }));
vi.mock('../src/config/firebase.js', () => ({ db: {}, auth: {}, default: {} }));

describe('Reabrir una sesión', () => {
  beforeEach(() => { store.writes = []; store.deletes = []; });
  it('descarta sus marcas ligadas sin borrarlas y no toca las demás', async () => {
    store.docs = {
      workout_results: [{ id: 'a', orgId: 'org', clientId: 'c', assignmentId: 'asg', workoutAssignmentId: 'asg', status: 'submitted' }],
      workout_assignments: [{ id: 'asg', orgId: 'org', clientId: 'c', status: 'completed' }],
      client_marks: [{ ...mark('m', 100, '01'), orgId: 'org', clientId: 'c' }, { ...linked('a', 110, '10'), orgId: 'org', clientId: 'c' }],
    };
    const { storage } = await import('../src/services/storage.js');
    await storage.reopenWorkoutResult('asg');
    const marks = store.writes.filter(w => w[0] === 'client_marks');
    expect(marks.map(w => [w[1], w[2].dismissed, w[2].value])).toEqual([['a_sq', true, 110]]);
    expect(store.deletes).toEqual([['workout_results', 'a']]);
  });
});
