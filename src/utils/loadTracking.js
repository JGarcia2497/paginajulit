/* Seguimiento de cargas (fase 10, parte 4).
   Un ejercicio de la biblioteca lleva `trackLoads: true` si el entrenador lo
   marca. En una sesión, cada ejercicio puede forzarlo (`trackLoads: true`) o
   quitarlo solo ahí (`trackLoads: false`); `null` o sin campo = sigue a la
   biblioteca. Un ejercicio marcado como Test (`isTest`) siempre lo lleva. Los ejercicios de cardio nunca lo llevan. Al asignar, el
   resultado se copia al `plannedSnapshot` (de ahí lo lee el portal). */

export const RIR_OPTIONS = [0, 1, 2, 3, 4]; // el último botón es "4+"

/** ¿Se hace seguimiento de este ejercicio de la sesión? */
export function resolveTrackLoads(entry, libraryExercise) {
  if (entry?.kind === 'cardio' || libraryExercise?.kind === 'cardio') return false;
  if (entry?.isTest === true) return true; // un test siempre pide kg, reps y RIR
  if (entry?.trackLoads === true) return true;
  if (entry?.trackLoads === false) return false;
  return libraryExercise?.trackLoads === true;
}

/** Valor a guardar en la sesión al cambiar el interruptor: solo se guarda
 *  cuando difiere de lo que ya dice la biblioteca. */
export function trackOverrideFor(wanted, libraryExercise) {
  return wanted === (libraryExercise?.trackLoads === true) ? null : wanted;
}

/** RPE equivalente a un RIR (RPE = 10 − RIR). El "4+" cuenta como 4. */
export const rpeFromRir = (rir) => (rir === null || rir === undefined || rir === '' ? null : 10 - Number(rir));
export const rirFromRpe = (rpe) => (rpe === null || rpe === undefined || rpe === '' ? null : Math.max(0, 10 - Number(rpe)));
