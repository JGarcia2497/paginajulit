import { addDaysKey, parseKey, startOfWeek, visibleDays, formatShortDay } from '../today/todayUtils';
import { toDateKey } from '../../utils/dateUtils';

/* Rangos del calendario compartido (Hoy y Agenda).
   range: '3d' (ayer, hoy y mañana respecto al día de referencia),
          '7d' (semana de lunes a domingo) o 'month'.
   view:  'planner' (una fila por cliente) o 'cards' (una columna por día).
   En la web se llaman "Clientes" y "Calendario" (fase 13); los valores
   internos no cambian para no perder la vista recordada.
   En Mes, Clientes enseña 28 días desde el lunes de la semana de
   referencia (la línea de días de la fase 7b) y Calendario, el mes natural. */

export const RANGES = [
  { value: '3d', label: '3 días' },
  { value: '7d', label: '7 días' },
  { value: 'month', label: 'Mes' },
];
export const VIEWS = [
  { value: 'planner', label: 'Clientes' },
  { value: 'cards', label: 'Calendario' },
];

export const PLANNER_MONTH_DAYS = 28;

const mondayKey = (key) => toDateKey(startOfWeek(parseKey(key)));

export function rangeDays(anchor, view, range) {
  if (range === '3d') return [-1, 0, 1].map(n => addDaysKey(anchor, n));
  if (range === '7d') { const m = mondayKey(anchor); return Array.from({ length: 7 }, (_, i) => addDaysKey(m, i)); }
  if (view === 'planner') { const m = mondayKey(anchor); return Array.from({ length: PLANNER_MONTH_DAYS }, (_, i) => addDaysKey(m, i)); }
  return visibleDays(parseKey(anchor), 'month');
}

/** Mueve el día de referencia un rango entero. */
export function shiftAnchor(anchor, view, range, dir) {
  if (range === '3d') return addDaysKey(anchor, 3 * dir);
  if (range === '7d') return addDaysKey(anchor, 7 * dir);
  if (view === 'planner') return addDaysKey(mondayKey(anchor), PLANNER_MONTH_DAYS * dir);
  const d = parseKey(anchor);
  return toDateKey(new Date(d.getFullYear(), d.getMonth() + dir, 1));
}

const fmtMonthYear = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' });
const fmtDayMonth = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });

export function rangeTitle(anchor, view, range, days) {
  if (range === 'month' && view === 'cards') {
    const t = fmtMonthYear.format(parseKey(anchor));
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  if (range === '3d' && days.length === 3) {
    return `${parseKey(days[0]).getDate()}–${fmtDayMonth.format(parseKey(days[2]))}`;
  }
  return `${fmtDayMonth.format(parseKey(days[0]))} – ${fmtDayMonth.format(parseKey(days[days.length - 1]))}`;
}

export const shortLabel = formatShortDay;
