/* Marcas (1RM) del deportista.
   - Cada 1RM nuevo es un registro nuevo con su fecha (colección client_marks):
     el anterior no se sobrescribe, así queda el historial para la gráfica de
     progreso.
   - Si el deportista tiene un test de 1RM (test_results), también cuenta como
     marca, con origen "Test". Se reconoce porque el nombre de la definición
     del test lleva "1RM" y el nombre de un ejercicio ("1RM Sentadilla").
   Todo aquí son funciones puras (sin Firestore). */

import { toDateKey } from './dateUtils.js';
import { setEstimate } from './loadAnalytics.js';

export const MARK_SOURCES = {
  coach: 'Añadida por ti',
  test: 'Test',
  test_day: 'Día de test',
  record: 'Récord de un entrenamiento'
};

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/* ¿La definición de test es de 1RM? ("1RM sentadilla", "Test 1 RM press", "Repetición máxima...") */
export function isOneRmTest(definition) {
  const n = norm(definition?.name);
  return /(^|[^a-z0-9])1\s*rm([^a-z0-9]|$)/.test(n) || n.includes('repeticion maxima');
}

/* Ejercicio al que se refiere un test de 1RM: el de nombre más largo que
   aparezca dentro del nombre del test. null si no hay ninguno. */
export function exerciseForTest(definition, exercises) {
  const n = norm(definition?.name);
  let best = null;
  (exercises || []).forEach(ex => {
    const en = norm(ex.name);
    if (en.length < 3 || !n.includes(en)) return;
    if (!best || en.length > norm(best.name).length) best = ex;
  });
  return best;
}

/* Marcas que salen de los tests de 1RM: [{ id, exerciseId, exerciseName, value, date, source: 'test' }] */
export function marksFromTests(results, definitions, exercises) {
  const defById = new Map((definitions || []).map(d => [String(d.id), d]));
  const marks = [];
  (results || []).forEach(r => {
    const def = defById.get(String(r.testDefinitionId));
    if (!def || !isOneRmTest(def)) return;
    const value = Number(r.numericValue);
    const unit = norm(r.unit || def.defaultUnit || 'kg');
    if (!(value > 0) || (unit && unit !== 'kg')) return;
    const ex = exerciseForTest(def, exercises);
    if (!ex) return;
    marks.push({
      id: `test-${r.id}`,
      exerciseId: String(ex.id),
      exerciseName: ex.name,
      value,
      date: String(r.performedAt || r.createdAt || '').slice(0, 10),
      createdAt: r.createdAt || r.performedAt || '',
      source: 'test'
    });
  });
  return marks;
}

/* Marcas agrupadas por ejercicio: Map(exerciseId → { exerciseId, exerciseName,
   latest, history }). `latest` es la de fecha más reciente (a igual fecha, la
   escrita después) e `history` las anteriores, de la más nueva a la más vieja. */
export function buildMarkMap(marks) {
  const byEx = new Map();
  (marks || []).forEach(m => {
    if (!m || !m.exerciseId || !(Number(m.value) > 0)) return;
    const id = String(m.exerciseId);
    if (!byEx.has(id)) byEx.set(id, []);
    byEx.get(id).push(m);
  });
  const out = new Map();
  byEx.forEach((list, id) => {
    const sorted = [...list].sort((a, b) =>
      String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    out.set(id, { exerciseId: id, exerciseName: sorted[0].exerciseName || '', latest: sorted[0], history: sorted.slice(1) });
  });
  return out;
}

/* 1RM vigente (kg) de un ejercicio o null. */
export function oneRmOf(markMap, exerciseId) {
  const v = Number(markMap?.get(String(exerciseId))?.latest?.value);
  return v > 0 ? v : null;
}

/* kg a partir de un % del 1RM, redondeado a 0,5 kg (lo que se carga en la barra). */
export function kgFromPercent(percent, oneRm) {
  const p = Number(percent);
  if (!(p > 0) || !(oneRm > 0)) return null;
  return Math.round((oneRm * p / 100) * 2) / 2;
}

/* ── Marcas que salen de los entrenamientos (fase 14) ──
   El deportista no escribe en client_marks: las marcas de un "día de test" se
   calculan leyendo sus resultados. Cuando el entrenador acepta, corrige o
   descarta algo de un resultado, se guarda un registro ligado a ese resultado
   y ese ejercicio (id `resultado_ejercicio`), que manda sobre el cálculo; así
   la misma marca no puede salir dos veces. `dismissed: true` = descartada. */

export const RECORD_MARGIN = 1; // kg por encima de la mejor marca para proponer un récord

export const linkedMarkId = (resultId, exerciseId) => `${resultId}_${exerciseId}`;

const numOf = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const isSubmitted = (r) => !r.status || r.status === 'submitted';
const whenOf = (r) => String(r.performedAt || r.createdAt || '');

/* Mejor serie de cada ejercicio en cada resultado enviado: la del 1RM estimado
   más alto entre las válidas (hasta 12 repeticiones contando el RIR). En un
   ejercicio marcado como Test solo cuentan sus series de test. */
export function bestSets(results) {
  const out = [];
  (results || []).forEach(r => {
    const at = whenOf(r);
    const day = at && !Number.isNaN(new Date(at).getTime()) ? toDateKey(new Date(at)) : '';
    if (!isSubmitted(r) || !day) return;
    const byEx = new Map();
    (r.loggedBlocks || []).forEach(b => (b.exercises || []).forEach(ex => {
      if (!ex.exerciseId) return;
      const isTest = ex.isTest === true;
      (ex.sets || []).forEach(s => {
        const load = numOf(s.loadLogged), reps = numOf(s.repsLogged), rirRaw = numOf(s.rirLogged);
        const rir = rirRaw === null ? null : Math.max(0, rirRaw);
        const est = setEstimate({ load, reps, rir });
        if (!est) return;
        const id = String(ex.exerciseId);
        const cur = byEx.get(id);
        const value = Math.round(est.e1rm * 10) / 10;
        if (cur && (cur.isTest !== isTest ? cur.isTest : cur.value >= value)) return;
        byEx.set(id, { resultId: String(r.id), exerciseId: id, exerciseName: ex.exerciseName || '', isTest, date: day, at, value, load, reps, rir });
      });
    }));
    out.push(...byEx.values());
  });
  return out;
}

/* Todas las marcas que cuentan: las guardadas (sin las descartadas ni las de
   una sesión que se ha reabierto) y las de los días de test sin corregir. */
export function effectiveMarks(saved, results) {
  const open = new Set((results || []).filter(r => !isSubmitted(r)).map(r => String(r.id)));
  const linked = new Set((saved || []).filter(m => m.resultId).map(m => String(m.id)));
  const kept = (saved || []).filter(m => !m.dismissed && !(m.resultId && open.has(String(m.resultId))));
  const tests = bestSets(results).filter(s => s.isTest && !linked.has(linkedMarkId(s.resultId, s.exerciseId)))
    .map(({ at, isTest: _t, ...s }) => ({ ...s, id: linkedMarkId(s.resultId, s.exerciseId), createdAt: at, source: 'test_day' }));
  return [...kept, ...tests];
}

/* Posibles récords: Map(exerciseId → la mejor serie propuesta). Una serie se
   propone si supera en 1 kg o más la mejor marca, o si el ejercicio no tiene
   ninguna (`first`). Lo descartado no vuelve, y desde ese momento solo se
   proponen entrenamientos posteriores. `marks` = todas las que cuentan. */
export function recordProposals({ results, saved, marks }) {
  const best = new Map();
  (marks || []).forEach(m => { const id = String(m.exerciseId); best.set(id, Math.max(best.get(id) || 0, Number(m.value) || 0)); });
  const linked = new Set();
  const dismissedAt = new Map();
  (saved || []).filter(m => m.resultId).forEach(m => {
    linked.add(String(m.id));
    if (!m.dismissed || m.source !== 'record') return;
    const id = String(m.exerciseId), at = String(m.updatedAt || '');
    if (at > (dismissedAt.get(id) || '')) dismissedAt.set(id, at);
  });
  const out = new Map();
  bestSets(results).forEach(s => {
    if (s.isTest || linked.has(linkedMarkId(s.resultId, s.exerciseId))) return;
    if (dismissedAt.has(s.exerciseId) && !(new Date(s.at) > new Date(dismissedAt.get(s.exerciseId)))) return;
    const top = best.get(s.exerciseId) || 0;
    if (top > 0 && s.value < top + RECORD_MARGIN) return;
    if (out.has(s.exerciseId) && out.get(s.exerciseId).value >= s.value) return;
    out.set(s.exerciseId, { ...s, first: !(top > 0) });
  });
  return out;
}
