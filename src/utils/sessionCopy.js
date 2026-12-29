/* La copia de una persona, lista para abrirla en el constructor. Un bloque de
   ciclo ya resuelto pasa a un bloque de fuerza por ejercicio (cada uno con sus
   series), porque el constructor no edita los ejercicios de un ciclo. */
export function editableSession(assignment) {
  const snap = assignment?.plannedSnapshot || {};
  const blocks = [...(snap.blocks || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).flatMap(b => {
    if (b.type !== 'cycle') return [b];
    return (b.exercises || []).map((ex, i) => ({
      id: `${b.id}-${i + 1}`, type: 'strength_single', name: ex.exerciseName || b.name || 'Bloque', description: i === 0 ? b.description || '' : '',
      rounds: Number(ex.plannedSets) || 1, exercises: [{ ...ex, order: 1 }],
    }));
  }).map((b, i) => ({ ...b, order: i + 1 }));
  return { id: String(assignment?.workoutId || ''), name: snap.name || 'Sesión', description: snap.description || '', estimatedDurationMinutes: snap.estimatedDurationMinutes, kindOverride: snap.kindOverride || '', blocks };
}
