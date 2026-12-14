import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { WEEKDAYS_SHORT, parseKey, addDaysKey, visibleDays, formatLongDay, formatMonth } from '../today/todayUtils';

// Iniciales de los días como en los calendarios en español (X = miércoles).
const DAY_INITIALS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/* Mini calendario mensual para elegir uno o varios días (ventana Asignar
   sesión). Cada día es un botón que se marca y desmarca.
   - selected: Set de claves AAAA-MM-DD elegidas.
   - busy: Set de días en los que el cliente ya tiene sesión (punto).
   - holidayOf(día): festivo de ese día (fondo rojo suave y su nombre).
   - onMonthChange(primerDía, últimoDía): para cargar los puntos del mes.
   Teclado: flechas para moverse entre días, Intro o espacio para marcar. */
export default function DayPicker({ selected, onToggle, todayKey, busy, holidayOf, initialMonth, onMonthChange }) {
  const [anchor, setAnchor] = useState(() => {
    const d = parseKey(initialMonth || todayKey);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [focusKey, setFocusKey] = useState(initialMonth || todayKey);
  const gridRef = useRef(null);
  const moved = useRef(false);

  const days = visibleDays(anchor, 'month');
  const month = anchor.getMonth();

  useEffect(() => {
    onMonthChange?.(days[0], days[days.length - 1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor]);

  // El día con el foco siempre es uno del mes que se ve.
  const tabKey = days.includes(focusKey) && parseKey(focusKey).getMonth() === month
    ? focusKey
    : days.find(d => parseKey(d).getMonth() === month);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    gridRef.current?.querySelector(`[data-day="${tabKey}"]`)?.focus();
  }, [tabKey]);

  const shift = (n) => setAnchor(a => new Date(a.getFullYear(), a.getMonth() + n, 1));

  const onKey = (e, d) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = addDaysKey(d, step);
    const nd = parseKey(next);
    if (nd.getMonth() !== month || nd.getFullYear() !== anchor.getFullYear()) {
      setAnchor(new Date(nd.getFullYear(), nd.getMonth(), 1));
    }
    moved.current = true;
    setFocusKey(next);
  };

  return (
    <div className="dpick">
      <div className="dpick__head">
        <button type="button" className="dpick__nav" onClick={() => shift(-1)} aria-label="Mes anterior">
          <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
        </button>
        <span className="dpick__month" aria-live="polite">{formatMonth(anchor)}</span>
        <button type="button" className="dpick__nav" onClick={() => shift(1)} aria-label="Mes siguiente">
          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
      <div className="dpick__grid" ref={gridRef} role="group" aria-label="Días">
        {DAY_INITIALS.map((w, i) => <span key={i} className="dpick__wd" aria-hidden="true" title={WEEKDAYS_SHORT[i]}>{w}</span>)}
        {days.map(d => {
          const outside = parseKey(d).getMonth() !== month;
          const holiday = holidayOf?.(d) || null;
          const isSel = selected.has(d);
          const hasSession = busy?.has(d);
          return (
            <button
              key={d}
              type="button"
              data-day={d}
              tabIndex={d === tabKey ? 0 : -1}
              className={[
                'dpick__day',
                outside ? 'dpick__day--outside' : '',
                d === todayKey ? 'dpick__day--today' : '',
                d < todayKey ? 'dpick__day--past' : '',
                holiday ? 'dpick__day--holiday' : '',
                isSel ? 'dpick__day--selected' : '',
              ].join(' ')}
              aria-pressed={isSel}
              aria-label={`${formatLongDay(d)}${d === todayKey ? ', hoy' : ''}${holiday ? `, festivo: ${holiday.name}` : ''}${hasSession ? ', ya tiene sesión' : ''}`}
              title={holiday ? `Festivo: ${holiday.name}` : undefined}
              onClick={() => { setFocusKey(d); onToggle(d); }}
              onKeyDown={(e) => onKey(e, d)}
            >
              {parseKey(d).getDate()}
              {hasSession && <span className="dpick__dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
