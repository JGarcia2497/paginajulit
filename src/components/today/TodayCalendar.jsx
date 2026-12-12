import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SESSION_STATES, SESSION_STATE_ORDER } from '../../utils/sessionStatus';
import { WEEKDAYS_SHORT, visibleDays, eventState, STATE_LABELS, formatMonth, formatShortDay, formatLongDay, parseKey } from './todayUtils';

/* Calendario de todos los deportistas para la pantalla Hoy.
   Semana o mes, flechas, botón Hoy. Cada sesión es un chip (deportista,
   entrenamiento, estado); pulsarlo abre la sesión. En móvil (`asList`) se
   pinta como lista por días. */
export default function TodayCalendar({
  anchor, view, todayKey, events, status, error,
  onPrev, onNext, onToday, onViewChange, onEventClick, onRetry, asList
}) {
  const days = useMemo(() => visibleDays(anchor, view), [anchor, view]);
  const currentMonth = anchor.getMonth();

  // Eventos visibles agrupados por día.
  const byDay = useMemo(() => {
    const map = new Map();
    for (const ev of events) {
      const state = eventState(ev, todayKey);
      if (!state) continue;
      if (!map.has(ev.date)) map.set(ev.date, []);
      map.get(ev.date).push({ ...ev, state });
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.clientName || '').localeCompare(b.clientName || '', 'es'));
    }
    return map;
  }, [events, todayKey]);

  const title = view === 'week'
    ? `Semana del ${formatShortDay(days[0])}`
    : formatMonth(anchor);

  const isCurrentRange = view === 'week'
    ? days.includes(todayKey)
    : parseKey(todayKey).getMonth() === currentMonth && parseKey(todayKey).getFullYear() === anchor.getFullYear();

  const Chip = ({ ev }) => (
    <li>
      <button
        type="button"
        className={`tcal__chip tcal__chip--${ev.state}`}
        style={{ '--state-color': SESSION_STATES[ev.state].color }}
        onClick={() => onEventClick(ev)}
        aria-label={`${ev.clientName}: ${ev.title}. ${STATE_LABELS[ev.state]}${ev.state === 'completed' && ev.rpe ? `, RPE ${ev.rpe}` : ''}`}
      >
        <span className="tcal__chip-name">{ev.clientName}</span>
        <span className="tcal__chip-title">{ev.title}</span>
        <span className="tcal__chip-state">
          {STATE_LABELS[ev.state]}{ev.state === 'completed' && ev.rpe ? ` · RPE ${ev.rpe}` : ''}
        </span>
      </button>
    </li>
  );

  let body;
  if (status === 'loading' && events.length === 0) {
    body = <p className="today__state" role="status">Cargando calendario…</p>;
  } else if (status === 'error') {
    body = (
      <div className="today__state today__state--error" role="alert">
        <p>No se pudo cargar el calendario. {error}</p>
        <button type="button" className="el__btn el__btn--ghost" onClick={onRetry}>Reintentar</button>
      </div>
    );
  } else if (asList) {
    const withEvents = days.filter(d => byDay.has(d) && (view === 'week' || parseKey(d).getMonth() === currentMonth));
    body = withEvents.length === 0 ? (
      <p className="today__state">No hay sesiones {view === 'week' ? 'esta semana' : 'este mes'}.</p>
    ) : (
      <ol className="tcal__list">
        {withEvents.map(d => (
          <li key={d} className={`tcal__list-day ${d === todayKey ? 'tcal__list-day--today' : ''}`}>
            <h3 className="tcal__list-date">
              {d === todayKey ? 'Hoy · ' : ''}{formatLongDay(d)}
            </h3>
            <ul className="tcal__chips">
              {byDay.get(d).map(ev => <Chip key={ev.id} ev={ev} />)}
            </ul>
          </li>
        ))}
      </ol>
    );
  } else {
    body = (
      <div className={`tcal__grid tcal__grid--${view}`}>
        {WEEKDAYS_SHORT.map(w => <div key={w} className="tcal__weekday" aria-hidden="true">{w}</div>)}
        {days.map(d => {
          const list = byDay.get(d) || [];
          const outside = view === 'month' && parseKey(d).getMonth() !== currentMonth;
          const max = view === 'month' ? 3 : Infinity;
          return (
            <section
              key={d}
              className={`tcal__day ${d === todayKey ? 'tcal__day--today' : ''} ${outside ? 'tcal__day--outside' : ''}`}
              aria-label={`${formatLongDay(d)}${list.length ? `, ${list.length} sesiones` : ''}`}
            >
              <span className="tcal__day-num">
                {d === todayKey ? <span className="tcal__today-pill">Hoy</span> : null}
                {parseKey(d).getDate()}
              </span>
              {list.length > 0 && (
                <ul className="tcal__chips">
                  {list.slice(0, max).map(ev => <Chip key={ev.id} ev={ev} />)}
                  {list.length > max && (
                    <li className="tcal__more">+{list.length - max} más</li>
                  )}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className="tcal">
      <div className="tcal__toolbar">
        <div className="tcal__nav">
          <button type="button" className="tcal__icon-btn" onClick={onPrev} aria-label={view === 'week' ? 'Semana anterior' : 'Mes anterior'}>
            <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />
          </button>
          <button type="button" className="tcal__icon-btn" onClick={onNext} aria-label={view === 'week' ? 'Semana siguiente' : 'Mes siguiente'}>
            <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
          </button>
          <button type="button" className="el__btn el__btn--ghost tcal__today-btn" onClick={onToday} disabled={isCurrentRange} title={view === 'week' ? 'Ir a esta semana' : 'Ir a este mes'}>
            Hoy
          </button>
          <h2 className="tcal__title" aria-live="polite">{title}</h2>
          {status === 'loading' && events.length > 0 && <span className="tcal__refreshing" role="status">Actualizando…</span>}
        </div>
        <div className="tcal__views" role="group" aria-label="Vista del calendario">
          {[['week', 'Semana'], ['month', 'Mes']].map(([v, l]) => (
            <button
              key={v}
              type="button"
              className={`tcal__view ${view === v ? 'tcal__view--active' : ''}`}
              aria-pressed={view === v}
              onClick={() => onViewChange(v)}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {body}

      <ul className="tcal__legend" aria-label="Leyenda">
        {SESSION_STATE_ORDER.map(k => (
          <li key={k}><span className="tcal__dot" style={{ background: SESSION_STATES[k].color }} aria-hidden="true" />{SESSION_STATES[k].label}</li>
        ))}
      </ul>
    </div>
  );
}

