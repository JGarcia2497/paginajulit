import { toDateKey } from './dateUtils.js';

/* Tests periódicos (fase 10, parte 7).
   Una definición de test puede llevar `frequencyWeeks` (cada cuántas semanas
   hay que repetirlo). Un test está pendiente de un deportista si nunca se ha
   hecho o si su último resultado tiene más de N semanas. Los tests de salto
   (`isJump`) miden altura en cm y admiten métricas extra escritas a mano. */

export const MAX_FREQUENCY_WEEKS = 52;
export const MAX_EXTRAS = 6;

// Tests de salto que se añaden al catálogo con un botón (altura en cm).
export const JUMP_TESTS = [
  { name: 'CMJ (salto con contramovimiento)', short: 'CMJ', protocol: 'Manos en la cintura, flexión rápida y salto máximo sin pasos previos.' },
  { name: 'SJ (salto desde sentadilla)', short: 'SJ', protocol: 'Parada de 2 s en flexión de unos 90° y salto máximo sin contramovimiento.' },
  { name: 'Abalakov (salto con brazos)', short: 'ABK', protocol: 'Como el CMJ pero con impulso libre de brazos.' },
  { name: 'DJ (drop jump)', short: 'DJ', protocol: 'Caída desde un cajón, contacto mínimo y salto máximo.' }
];

// Sugerencias de métricas extra (las escribe el entrenador a mano).
export const JUMP_EXTRA_HINTS = [
  { label: 'Tiempo de vuelo', unit: 'ms' },
  { label: 'Tiempo de contacto', unit: 'ms' },
  { label: 'Potencia pico', unit: 'W' },
  { label: 'RSI', unit: '' }
];

export const isJumpTest = (def) => def?.isJump === true;

/** Semanas entre pruebas o null si el test no es periódico. */
export function testFrequency(def) {
  const n = Number(def?.frequencyWeeks);
  return Number.isInteger(n) && n >= 1 && n <= MAX_FREQUENCY_WEEKS ? n : null;
}

/** Normaliza las métricas extra de un resultado: solo las que tienen nombre y
 *  un número válido. */
export function cleanExtras(extras) {
  return (extras || [])
    .map(e => ({ label: String(e?.label || '').trim().slice(0, 40), value: Number(String(e?.value ?? '').replace(',', '.')), unit: String(e?.unit || '').trim().slice(0, 12) }))
    .filter(e => e.label && Number.isFinite(e.value))
    .slice(0, MAX_EXTRAS);
}

const dayOf = (r) => {
  const iso = r?.performedAt || r?.createdAt;
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? toDateKey(d) : null;
};
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);

/** Tests pendientes de un deportista: [{ def, lastDate, daysLate }] (daysLate
 *  = días de retraso sobre la fecha que tocaba; null si nunca se ha hecho). */
export function pendingTestsFor(definitions, results, todayKey) {
  const out = [];
  (definitions || []).forEach(def => {
    const weeks = testFrequency(def);
    if (!weeks) return;
    const days = (results || [])
      .filter(r => String(r.testDefinitionId) === String(def.id))
      .map(dayOf).filter(Boolean).sort();
    const last = days[days.length - 1] || null;
    if (!last) { out.push({ def, lastDate: null, daysLate: null }); return; }
    const late = daysBetween(last, todayKey) - weeks * 7;
    if (late > 0) out.push({ def, lastDate: last, daysLate: late });
  });
  return out.sort((a, b) => (b.daysLate ?? Infinity) - (a.daysLate ?? Infinity));
}

/** Serie de evolución de un test numérico: [{ date, value, id }] y su mejor
 *  marca según la dirección ('lower' = menor es mejor; por defecto, mayor). */
export function testSeries(definition, results) {
  const points = (results || [])
    .filter(r => String(r.testDefinitionId) === String(definition?.id) && Number.isFinite(Number(r.numericValue)))
    .map(r => ({ id: r.id, date: dayOf(r), value: Number(r.numericValue), unit: r.unit || definition?.defaultUnit || definition?.unit || '', extras: r.extras || [] }))
    .filter(p => p.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  const lower = definition?.comparisonDirection === 'lower';
  let best = null;
  points.forEach(p => { if (!best || (lower ? p.value < best.value : p.value > best.value)) best = p; });
  return { points, best, lower };
}
