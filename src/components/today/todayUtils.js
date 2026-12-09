import { toDateKey } from '../../utils/dateUtils';

// Utilidades de fechas y estados para la pantalla Hoy.

export const WEEKDAYS_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysKey(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return toDateKey(d);
}

/** Lunes de la semana de `date` (semana de lunes a domingo). */
export function startOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dow = (d.getDay() + 6) % 7; // 0 = lunes
  d.setDate(d.getDate() - dow);
  return d;
}

/** Días (claves AAAA-MM-DD) que se ven en la vista: semana o mes completo
 *  (el mes empieza en lunes y acaba en domingo, con días de los meses
 *  vecinos para completar filas). */
export function visibleDays(anchor, view) {
  let start;
  let count;
  if (view === 'week') {
    start = startOfWeek(anchor);
    count = 7;
  } else {
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    start = startOfWeek(first);
    const end = startOfWeek(last);
    end.setDate(end.getDate() + 6);
    count = Math.round((end - start) / 86400000) + 1;
  }
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return toDateKey(d);
  });
}

/** Estado que se pinta: completed (verde), scheduled (índigo), missed (naranja)
 *  o null (canceladas e hitos de programa, que aquí no se enseñan). */
export function eventState(ev, todayKey) {
  if (ev.type === 'free_session') return ev.status === 'submitted' ? 'completed' : null;
  if (ev.type !== 'workout') return null;
  if (ev.status === 'cancelled') return null;
  if (ev.status === 'completed') return 'completed';
  if (ev.status === 'missed') return 'missed';
  return ev.date < todayKey ? 'missed' : 'scheduled';
}

export const STATE_LABELS = {
  completed: 'Completada',
  scheduled: 'Programada',
  missed: 'Perdida',
};

export function clientFullName(c) {
  if (!c) return 'Deportista';
  return `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Deportista';
}

const fmtLong = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtMonth = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' });

export const formatLongDay = (key) => fmtLong.format(parseKey(key));
export const formatShortDay = (key) => fmtShort.format(parseKey(key));
export const formatMonth = (date) => fmtMonth.format(date);

/** "hoy", "ayer", "hace 3 días" o la fecha corta. */
export function relativeDay(key, todayKey) {
  if (!key) return '';
  if (key === todayKey) return 'hoy';
  if (key === addDaysKey(todayKey, -1)) return 'ayer';
  const diff = Math.round((parseKey(todayKey) - parseKey(key)) / 86400000);
  if (diff > 1 && diff < 7) return `hace ${diff} días`;
  return formatShortDay(key);
}

/** Fecha local AAAA-MM-DD de un resultado (cuándo se hizo). */
export function resultDayKey(r) {
  const iso = r?.performedAt || r?.createdAt;
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : toDateKey(d);
}
