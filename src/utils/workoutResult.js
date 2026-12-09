// Campos de un resultado de sesión (workout_results) que se leen en varias
// pantallas: molestias del deportista, feedback y revisión del entrenador.

// Zonas de molestia. El id es lo que se guarda (y lo que validan las reglas).
export const DISCOMFORT_AREAS = [
  { id: 'cuello', label: 'Cuello' },
  { id: 'hombro', label: 'Hombro' },
  { id: 'codo', label: 'Codo' },
  { id: 'muneca', label: 'Muñeca' },
  { id: 'espalda_alta', label: 'Espalda alta' },
  { id: 'lumbar', label: 'Zona lumbar' },
  { id: 'cadera', label: 'Cadera' },
  { id: 'rodilla', label: 'Rodilla' },
  { id: 'tobillo', label: 'Tobillo' },
  { id: 'otra', label: 'Otra' },
];

export const DISCOMFORT_SIDES = [
  { id: 'left', label: 'Izquierdo' },
  { id: 'right', label: 'Derecho' },
  { id: 'both', label: 'Ambos' },
];

const areaLabel = (id) => DISCOMFORT_AREAS.find(a => a.id === id)?.label || 'Otra';
const sideLabel = (id) => DISCOMFORT_SIDES.find(s => s.id === id)?.label?.toLowerCase() || '';

export function hasDiscomfort(result) {
  return result?.discomfortReported === true;
}

/** "Rodilla · izquierdo · 6/10" */
export function discomfortSummary(result) {
  if (!hasDiscomfort(result)) return '';
  return [
    areaLabel(result.discomfortArea),
    sideLabel(result.discomfortSide),
    result.discomfortIntensity ? `${result.discomfortIntensity}/10` : ''
  ].filter(Boolean).join(' · ');
}

/** Campos de molestia listos para guardar (todo a null si no hay). */
export function discomfortFields({ reported, area, side, intensity }) {
  if (reported !== true) {
    return { discomfortReported: reported === false ? false : null, discomfortArea: null, discomfortSide: null, discomfortIntensity: null };
  }
  return {
    discomfortReported: true,
    discomfortArea: area,
    discomfortSide: side,
    discomfortIntensity: Math.round(Number(intensity)),
  };
}

// El feedback del entrenador se guarda en feedbackText. Hubo pantallas que
// lo buscaban en "coachFeedback" (nunca se escribía): se leen los dos.
export function coachFeedbackOf(result) {
  return result?.feedbackText || result?.coachFeedback || '';
}

/** Timestamp de Firestore, Date o texto ISO → Date (o null). */
export function toJsDate(value) {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function isReviewed(result) {
  return !!result?.reviewedAt;
}
