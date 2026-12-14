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

/* ── Cardio (fase 8) ──
   Cada bloque de cardio del resultado (loggedBlocks con kind 'cardio')
   guarda `summary`: { timeMin, distanceKm, hrAvg, hrMax, rpe, roundsDone }.
   Al enviar la sesión se suman en `cardioTotals` (lo que enseña Hoy). La
   sesión libre de tipo Cardio guarda directamente `cardioTotals`. */
export const EMPTY_CARDIO_SUMMARY = { timeMin: null, distanceKm: null, hrAvg: null, hrMax: null, rpe: null, roundsDone: null };

const n = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

/** Suma de los bloques de cardio, o null si no hay ninguno con datos. */
export function cardioTotalsFromBlocks(loggedBlocks) {
  const sums = (loggedBlocks || []).filter(b => b?.kind === 'cardio').map(b => b.summary || {});
  if (sums.length === 0) return null;
  let timeMin = 0, distanceKm = 0, hrMax = null, hrWeighted = 0, hrWeight = 0;
  let any = false;
  sums.forEach(s => {
    const t = n(s.timeMin), d = n(s.distanceKm), avg = n(s.hrAvg), max = n(s.hrMax);
    if (t !== null) { timeMin += t; any = true; }
    if (d !== null) { distanceKm += d; any = true; }
    if (max !== null) { hrMax = hrMax === null ? max : Math.max(hrMax, max); any = true; }
    if (avg !== null) { const w = t || 1; hrWeighted += avg * w; hrWeight += w; any = true; }
  });
  if (!any) return null;
  return {
    timeMin: timeMin || null,
    distanceKm: distanceKm ? Math.round(distanceKm * 100) / 100 : null,
    hrAvg: hrWeight ? Math.round(hrWeighted / hrWeight) : null,
    hrMax,
  };
}

/** "45 min · 8,2 km · FC 150/178" (lo que haya) o '' */
export function cardioTotalsText(totals) {
  if (!totals) return '';
  const parts = [];
  if (n(totals.timeMin) !== null) parts.push(`${String(n(totals.timeMin)).replace('.', ',')} min`);
  if (n(totals.distanceKm) !== null) parts.push(`${String(n(totals.distanceKm)).replace('.', ',')} km`);
  const avg = n(totals.hrAvg), max = n(totals.hrMax);
  if (avg !== null || max !== null) parts.push(`FC ${avg ?? '—'}/${max ?? '—'}`);
  return parts.join(' · ');
}
