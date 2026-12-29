import { useLayoutEffect, useRef, useState } from 'react';
import { SESSION_STATES } from '../../utils/sessionStatus';
import { WEEKDAYS_SHORT, formatLongDay, parseKey, STATE_LABELS } from '../today/todayUtils';
import ScrollShadow from '../ui/ScrollShadow';
import TeamCard from './TeamCard';

// Medidas de la casilla del mes (px). Deben coincidir con TeamCalendar.css
// (.tcv__month y .tcv__card--small).
const MONTH = { weekdays: 14, gap: 2, border: 2, padding: 2, number: 11, line: 14 };

/* Cuántas líneas (sesiones o "+N más") caben enteras en una casilla del mes:
   el alto lo pone el CSS a partir de la ventana y aquí solo se mide. */
function useMonthLines(rows, enabled) {
  const ref = useRef(null);
  const [lines, setLines] = useState(3);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return undefined;
    const measure = () => {
      const cell = (el.clientHeight - MONTH.weekdays - MONTH.gap * rows) / rows;
      const free = cell - MONTH.border - MONTH.padding - MONTH.number;
      setLines(Math.max(1, Math.floor((free + 0.01) / MONTH.line)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rows, enabled]);
  return [ref, lines];
}

const dow = (key) => (parseKey(key).getDay() + 6) % 7;

/* Vista "Calendario" (cards): una columna por día (3 y 7 días) con las sesiones de todos
   los clientes como tarjetas de dos líneas (cliente y sesión; el estado va en
   la barrita de color y, completo, en el `title`); en Mes, el mes natural
   entero sin scroll, con tantas sesiones por casilla como quepan ("+N más"
   abre el día); en el móvil, una lista por días.
   En 3 y 7 días las columnas tienen alto fijo y comparten un solo scroll
   vertical (la cabecera de cada día queda fija), sin "+N más". */
export default function CardsView({
  days, byDay, mode, range, todayKey, holidayOf, draggable, drag, onOpen, onMore, month, status, error, onRetry,
}) {
  const loading = status === 'loading' && byDay === null;
  const weeks = days.length / 7;
  const [monthRef, lines] = useMonthLines(weeks, mode === 'month' && !loading && status !== 'error');

  if (status === 'error') {
    return (
      <div className="tm__state tm__state--error" role="alert">
        <p>No se pudo cargar el calendario. {error}</p>
        <button type="button" className="el__btn el__btn--ghost" onClick={onRetry}>Reintentar</button>
      </div>
    );
  }
  if (loading) return <p className="tm__state" role="status">Cargando calendario…</p>;

  const holidayTitle = (d) => {
    const h = holidayOf?.(d);
    return h ? `Festivo: ${h.name}${h.tentative ? ' (pendiente de confirmar)' : ''}` : undefined;
  };
  const dayCls = (d) => [
    'tcv__day',
    d === todayKey ? 'tcv__day--today' : '',
    holidayOf?.(d) ? 'tcv__day--holiday' : '',
    dow(d) >= 5 ? 'tcv__day--weekend' : '',
    drag?.overKey === d ? 'tcv__day--drop' : '',
  ].filter(Boolean).join(' ');

  // size: 'full' (lista del móvil, tres líneas), 'two' (columnas) o 'small' (mes, una línea).
  const card = (ev, size = 'full') => {
    if (ev.type === 'team') {
      const move = draggable && drag.canDrag(ev);
      return <li key={ev.id}><TeamCard ev={ev} size={size} onOpen={onOpen} dragProps={move ? { draggable: true, ...drag.itemProps(ev) } : null} /></li>;
    }
    const rpe = ev.state === 'completed' && ev.rpe ? `RPE ${ev.rpe}` : '';
    const st = SESSION_STATES[ev.state];
    const can = draggable && drag.canDrag(ev);
    return (
      <li key={ev.id}>
        <button type="button" className={`tcv__card tcv__card--${ev.state} tcv__card--${size}`}
          style={{ '--state-color': st?.color }}
          onClick={(e) => onOpen(ev, e.currentTarget.getBoundingClientRect())}
          title={`${ev.clientName} · ${ev.title} · ${STATE_LABELS[ev.state]}${rpe ? ` · ${rpe}` : ''}${ev.state === 'cancelled' && ev.cancelReason ? ` · ${ev.cancelReason}` : ''}${can ? ' · Arrastra a otro día para reprogramar' : ''}`}
          aria-label={`${ev.clientName}: ${ev.title}. ${STATE_LABELS[ev.state]}${rpe ? `, ${rpe}` : ''}. Abrir menú de la sesión`}
          aria-haspopup="menu"
          draggable={can || undefined}
          {...(can ? drag.itemProps(ev) : {})}>
          {size === 'two' ? (
            <span className="tcv__card-top">
              <span className="tcv__card-name">{ev.clientName}</span>
              {rpe && <span className="tcv__card-rpe">{rpe}</span>}
            </span>
          ) : <span className="tcv__card-name">{ev.clientName}</span>}
          {size !== 'small' && <span className="tcv__card-title">{ev.title}</span>}
          {size === 'full' && <span className="tcv__card-state">{STATE_LABELS[ev.state]}{rpe ? ` · ${rpe}` : ''}</span>}
        </button>
      </li>
    );
  };

  const moreBtn = (d, total, hidden) => (
    <button type="button" className="tcv__more" onClick={(e) => onMore(d, e.currentTarget.getBoundingClientRect())}
      aria-label={`Ver las ${total} sesiones del ${formatLongDay(d)}`}>+{hidden} más</button>
  );

  if (mode === 'list') {
    const shown = days.filter(d => range !== 'month' || (byDay.get(d)?.length && parseKey(d).getMonth() === month));
    if (shown.length === 0) return <p className="tm__state">No hay sesiones en este rango.</p>;
    return (
      <ol className="tcv__list">
        {shown.map(d => (
          <li key={d} className={`tcv__list-day ${d === todayKey ? 'tcv__list-day--today' : ''}`}>
            <h3 className="tcv__list-date">
              {d === todayKey ? 'Hoy · ' : ''}{formatLongDay(d)}
              {holidayOf?.(d) && <span className="tcv__holiday"> · Festivo: {holidayOf(d).name}</span>}
            </h3>
            {(byDay.get(d) || []).length === 0
              ? <p className="tm__state tm__state--inline">Sin sesiones</p>
              : <ul className="tcv__cards">{byDay.get(d).map(ev => card(ev))}</ul>}
          </li>
        ))}
      </ol>
    );
  }

  if (mode === 'month') {
    return (
      <div ref={monthRef} className="tcv__month" style={{ '--rows': weeks }}>
        {WEEKDAYS_SHORT.map(w => <div key={w} className="tcv__weekday" aria-hidden="true">{w}</div>)}
        {days.map(d => {
          const list = byDay.get(d) || [];
          const outside = parseKey(d).getMonth() !== month;
          // Si no caben todas, la última línea es para "+N más".
          const shown = list.length <= lines ? list : list.slice(0, lines - 1);
          const hidden = list.length - shown.length;
          return (
            <section key={d} className={`${dayCls(d)} ${outside ? 'tcv__day--outside' : ''}`} title={holidayTitle(d)}
              aria-label={`${formatLongDay(d)}${list.length ? `, ${list.length} sesiones` : ''}`}
              {...(draggable ? drag.dayProps(d) : {})}>
              <span className="tcv__num">{parseKey(d).getDate()}</span>
              {shown.length > 0 && <ul className="tcv__cards">{shown.map(ev => card(ev, 'small'))}</ul>}
              {hidden > 0 && moreBtn(d, list.length, hidden)}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <ScrollShadow className="tcv__colswrap" innerClassName="tcv__cols" innerStyle={{ '--cols': days.length }}>
      {days.map(d => {
        const list = byDay.get(d) || [];
        return (
          <section key={d} className={dayCls(d)} title={holidayTitle(d)}
            aria-label={`${formatLongDay(d)}${list.length ? `, ${list.length} sesiones` : ''}`}
            {...(draggable ? drag.dayProps(d) : {})}>
            <header className="tcv__head">
              <span className="tcv__wd">{WEEKDAYS_SHORT[dow(d)]}</span>
              <span className="tcv__num tcv__num--head">{parseKey(d).getDate()}</span>
              {holidayOf?.(d) && <span className="tcv__holiday-tag">· {holidayOf(d).name}</span>}
            </header>
            {list.length > 0 && <ul className="tcv__cards">{list.map(ev => card(ev, 'two'))}</ul>}
          </section>
        );
      })}
    </ScrollShadow>
  );
}
