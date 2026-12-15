/* Check-in semanal (fase 10).
   - Cada semana hay UN check-in por deportista: id `${clientId}_${weekKey}`.
   - `weekKey` es el día en que se abre (por defecto el domingo): el último
     día configurado que no sea posterior a hoy. El deportista lo ve desde ese
     día hasta que lo envía.
   Funciones puras (sin Firestore). */

import { toDateKey } from './dateUtils';

const parse = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };

export const DEFAULT_CHECKIN_DAY = 6; // 0 = lunes … 6 = domingo
export const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

/* Último día `dayOfWeek` (0 = lunes) que no es posterior a `todayKey`. */
export function checkinWeekKey(todayKey, dayOfWeek = DEFAULT_CHECKIN_DAY) {
  const d = parse(todayKey);
  const dow = (d.getDay() + 6) % 7;
  const back = (dow - Number(dayOfWeek) + 7) % 7;
  d.setDate(d.getDate() - back);
  return toDateKey(d);
}

export const checkinId = (clientId, weekKey) => `${clientId}_${weekKey}`;
