/* Marcas (1RM) del deportista.
   - Cada 1RM nuevo es un registro nuevo con su fecha (colección client_marks):
     el anterior no se sobrescribe, así queda el historial para la gráfica de
     progreso.
   - Si el deportista tiene un test de 1RM (test_results), también cuenta como
     marca, con origen "Test". Se reconoce porque el nombre de la definición
     del test lleva "1RM" y el nombre de un ejercicio ("1RM Sentadilla").
   Todo aquí son funciones puras (sin Firestore). */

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
