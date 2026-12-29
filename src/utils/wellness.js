/* Bienestar. Desde la fase 14 se pregunta en cada sesión (`wellbeing`, 1-5).
   Los check-ins semanales antiguos llevaban cinco escalas (5 = lo mejor): ya
   no se piden, pero su nota media se sigue leyendo.
   Todo aquí son funciones puras (sin Firestore). */

const WELLNESS_KEYS = ['sleep', 'fatigue', 'soreness', 'stress', 'mood'];

const isScale = (v) => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 5 && v !== null && v !== '';

/* Nota media (1-5) de un check-in, o null si no tiene ninguna escala. */
export function wellnessScore(wellness) {
  const vals = WELLNESS_KEYS.map(k => wellness?.[k]).filter(isScale).map(Number);
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/* ── Bienestar por sesión (fase 14) ──
   Campo `wellbeing` del resultado: 1 (muy mal) a 5 (muy bien); null = se saltó
   la pregunta; sin campo = no se preguntó. */
export const LOW_WELLBEING = 2;
export const WELLBEING_DROP = 1.5;
export const WELLBEING_WINDOW = 5;

export const wellbeingOf = (result) => (isScale(result?.wellbeing) ? Number(result.wellbeing) : null);

const stamp = (r) => String(r?.performedAt || r?.createdAt || '');

/* Ids de los resultados con bienestar bajo de UN cliente: marcó 1 o 2, o está
   1,5 puntos o más por debajo de la media de sus (hasta) 5 anteriores. */
export function lowWellbeingIds(results) {
  const out = new Set();
  const prev = [];
  (results || [])
    .filter(r => (!r.status || r.status === 'submitted') && wellbeingOf(r) !== null)
    .sort((a, b) => stamp(a).localeCompare(stamp(b)))
    .forEach(r => {
      const v = wellbeingOf(r);
      const last = prev.slice(-WELLBEING_WINDOW);
      const mean = last.length ? last.reduce((a, b) => a + b, 0) / last.length : null;
      if (v <= LOW_WELLBEING || (mean !== null && mean - v >= WELLBEING_DROP)) out.add(r.id);
      prev.push(v);
    });
  return out;
}

export const fmtScore = (n) => (n === null || n === undefined ? '—' : (Math.round(n * 10) / 10).toString().replace('.', ','));
