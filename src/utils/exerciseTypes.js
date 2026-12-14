/* Tipo de ejercicio: Fuerza o Cardio (campo `kind` del ejercicio).

   Antes solo existía `type` (heredado de la V8: 'Weight/Reps', 'Time',
   'Distance'), que dice cómo se mide y lo usa la analítica de progreso. Se
   conserva tal cual y se amplía:
   - `kind`: 'strength' | 'cardio'. Los ejercicios guardados antes de la
     fase 8 no lo tienen y cuentan como Fuerza (además, la biblioteca se lo
     escribe una vez; ver storage.migrateExerciseKinds).
   - `cardioMetrics`: en los de cardio, qué se puede prescribir (tiempo,
     distancia, ritmo, vatios, cadencia, nivel).
   - `type`: en los de cardio pasa a 'Time' o 'Distance' según lo que se
     prescriba, para que la analítica los siga entendiendo. */

export const EXERCISE_KINDS = [
  { id: 'strength', label: 'Fuerza' },
  { id: 'cardio', label: 'Cardio' },
];

export const CARDIO_METRICS = [
  { id: 'time', label: 'Tiempo' },
  { id: 'distance', label: 'Distancia' },
  { id: 'pace', label: 'Ritmo' },
  { id: 'watts', label: 'Vatios' },
  { id: 'cadence', label: 'Cadencia' },
  { id: 'level', label: 'Nivel' },
];

const METRIC_IDS = CARDIO_METRICS.map(m => m.id);
const DEFAULT_CARDIO_METRICS = ['time', 'distance'];

export function exerciseKind(ex) {
  return ex?.kind === 'cardio' ? 'cardio' : 'strength';
}

export function isCardioExercise(ex) {
  return exerciseKind(ex) === 'cardio';
}

/** Lo que se puede prescribir de un ejercicio de cardio, en orden fijo. */
export function cardioMetricsOf(ex) {
  if (!isCardioExercise(ex)) return [];
  const list = Array.isArray(ex.cardioMetrics) ? ex.cardioMetrics : [];
  const valid = METRIC_IDS.filter(id => list.includes(id));
  return valid.length ? valid : DEFAULT_CARDIO_METRICS;
}

/** "Tiempo · vatios · cadencia" (la primera en mayúscula). */
export function cardioMetricsText(ex) {
  return cardioMetricsOf(ex)
    .map((id, i) => {
      const label = CARDIO_METRICS.find(m => m.id === id).label;
      return i === 0 ? label : label.toLowerCase();
    })
    .join(' · ');
}

/** Valor de `type` (cómo se mide) que se guarda junto a `kind`. */
export function legacyExerciseType(kind, metrics, previousType) {
  if (kind === 'cardio') {
    if (metrics.includes('time')) return 'Time';
    if (metrics.includes('distance')) return 'Distance';
    return 'Time';
  }
  return previousType || 'Weight/Reps';
}

/** Filtro Todos / Fuerza / Cardio de las listas de ejercicios. */
export const KIND_FILTER_OPTIONS = [
  { value: 'all', label: 'Todos' },
  { value: 'strength', label: 'Fuerza' },
  { value: 'cardio', label: 'Cardio' },
];

export function matchesKindFilter(ex, filter) {
  return !filter || filter === 'all' || exerciseKind(ex) === filter;
}
