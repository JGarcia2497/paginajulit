import { useCallback, useEffect, useMemo, useState } from 'react';
import { getHolidays, seedHolidaysOnce } from '../services/holidays';

/* Festivos de la organización, compartidos por todas las pantallas (Hoy,
   Agenda, seguimiento de semanas, catálogo). Se cargan una vez por visita y
   cualquier cambio en el catálogo los recarga en todas (reloadHolidays).
   La primera vez que un entrenador los carga se añade la precarga.

   Devuelve { holidays, byDate, holidayOf(dateKey), reload }. */

let cache = null;          // Promise<lista>
const listeners = new Set();

function load(force = false) {
  if (!cache || force) {
    cache = (async () => {
      let list = await getHolidays();
      try {
        const added = await seedHolidaysOnce(list);
        if (added > 0) list = await getHolidays();
      } catch (err) {
        console.error('No se pudo precargar los festivos:', err);
      }
      return list;
    })().catch(err => {
      console.error('No se pudieron cargar los festivos:', err);
      cache = null;
      return [];
    });
  }
  return cache;
}

export function reloadHolidays() {
  const p = load(true);
  p.then(list => listeners.forEach(l => l(list)));
  return p;
}

/** Al cerrar sesión (otra organización, otro rol). */
export function resetHolidays() {
  cache = null;
}

export function useHolidays() {
  const [holidays, setHolidays] = useState([]);

  useEffect(() => {
    let alive = true;
    const listener = (list) => { if (alive) setHolidays(list); };
    listeners.add(listener);
    load().then(listener);
    return () => { alive = false; listeners.delete(listener); };
  }, []);

  const byDate = useMemo(() => new Map(holidays.map(h => [h.date, h])), [holidays]);
  const holidayOf = useCallback((dateKey) => byDate.get(dateKey) || null, [byDate]);

  return { holidays, byDate, holidayOf, reload: reloadHolidays };
}
