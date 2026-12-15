/* Bienestar semanal (fase 10).
   Cinco escalas de 1 a 5 que el deportista marca en el check-in semanal.
   En todas, 5 es lo mejor (dormir bien, fresco, sin dolor, sin estrés, ánimo
   alto): así una sola nota media sirve para toda la web.
   Todo aquí son funciones puras (sin Firestore). */

export const WELLNESS_ITEMS = [
  { key: 'sleep', label: 'Sueño', low: 'Muy malo', high: 'Muy bueno' },
  { key: 'fatigue', label: 'Fatiga', low: 'Agotado', high: 'Fresco' },
  { key: 'soreness', label: 'Dolor muscular', low: 'Mucho', high: 'Ninguno' },
  { key: 'stress', label: 'Estrés', low: 'Mucho', high: 'Ninguno' },
  { key: 'mood', label: 'Ánimo', low: 'Muy bajo', high: 'Muy alto' },
];

export const WELLNESS_KEYS = WELLNESS_ITEMS.map(i => i.key);

/* Qué caída cuenta como "bienestar bajo": más de un 20 % por debajo de la
   media de las 4 semanas anteriores. */
export const WELLNESS_DROP = 0.2;
export const WELLNESS_WINDOW = 4;

const isScale = (v) => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 5 && v !== null && v !== '';

/* Nota media (1-5) de un check-in, o null si no tiene ninguna escala. */
export function wellnessScore(wellness) {
  const vals = WELLNESS_KEYS.map(k => wellness?.[k]).filter(isScale).map(Number);
  if (vals.length === 0) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/* Check-ins con bienestar, de más antiguo a más nuevo, con su nota. */
export function wellnessSeries(checkins) {
  return (checkins || [])
    .filter(c => wellnessScore(c.wellness) !== null)
    .map(c => ({ weekKey: c.weekKey, score: wellnessScore(c.wellness), wellness: c.wellness, checkin: c }))
    .sort((a, b) => String(a.weekKey).localeCompare(String(b.weekKey)));
}

/* ¿Ha caído el bienestar del último check-in? Compara su nota con la media de
   los 4 anteriores (hacen falta al menos 2). → null o { last, avg, drop, weekKey }. */
export function lowWellness(checkins) {
  const series = wellnessSeries(checkins);
  if (series.length < 3) return null;
  const last = series[series.length - 1];
  const prev = series.slice(-1 - WELLNESS_WINDOW, -1);
  if (prev.length < 2) return null;
  const avg = prev.reduce((a, b) => a + b.score, 0) / prev.length;
  const drop = avg > 0 ? (avg - last.score) / avg : 0;
  return drop > WELLNESS_DROP ? { last: last.score, avg, drop, weekKey: last.weekKey, wellness: last.wellness } : null;
}

export const fmtScore = (n) => (n === null || n === undefined ? '—' : (Math.round(n * 10) / 10).toString().replace('.', ','));
