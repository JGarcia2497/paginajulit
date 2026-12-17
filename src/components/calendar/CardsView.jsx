import { useLayoutEffect, useRef, useState } from 'react';
import { SESSION_STATES } from '../../utils/sessionStatus';
import { WEEKDAYS_SHORT, formatLongDay, parseKey, STATE_LABELS } from '../today/todayUtils';

const dow = (key) => (parseKey(key).getDay() + 6) % 7;

/* Vista Tarjetas: una columna por día (3 y 7 días) con las sesiones de todos
   los clientes como tarjetas; en Mes, la rejilla del mes natural con hasta 2
   sesiones por día; en el móvil, una lista por días. "+N más" abre el día. */
export default function CardsView({
  days, byDay, mode, range, todayKey, holidayOf, fill, draggable, drag, onOpen, onMore, month, status, error, onRetry,
}) {
  const gridRef = useRef(null);
  const [fits, setFits] = useState({});
  const loading = status === 'loading' && byDay === null;
  const grid = mode === 'columns' && !loading && status !== 'error';

  // Con fill (Agenda): cuántas tarjetas caben en cada columna, medido tras pintar.
  useLayoutEffect(() => {
    if (!fill || !grid) return undefined;
    const el = gridRef.current;
    if (!el) return undefined;
    const measure = () => {
      const next = {};
      el.querySelectorAll('[data-day]').forEach(ul => {
        const items = [...ul.children];
        next[ul.dataset.day] = items.filter(li => li.offsetTop + li.offsetHeight <= ul.clientHeight + 1).length;
      });
      setFits(prev => (Object.keys(next).length === Object.keys(prev).length && Object.entries(next).every(([d, k]) => prev[d] === k) ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fill, grid, byDay, days]);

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
    'cv__day',
    d === todayKey ? 'cv__day--today' : '',
    holidayOf?.(d) ? 'cv__day--holiday' : '',
    dow(d) >= 5 ? 'cv__day--weekend' : '',
    drag?.overKey === d ? 'cv__day--drop' : '',
  ].filter(Boolean).join(' ');

  const card = (ev, small = false, hidden = false) => {
    const st = SESSION_STATES[ev.state];
    const can = draggable && drag.canDrag(ev);
    return (
      <li key={ev.id} className={hidden ? 'cv__li--hidden' : undefined} aria-hidden={hidden || undefined}>
        <button type="button" className={`cv__card cv__card--${ev.state} ${small ? 'cv__card--small' : ''}`}
          style={{ '--state-color': st?.color }}
          tabIndex={hidden ? -1 : undefined}
          onClick={(e) => onOpen(ev, e.currentTarget.getBoundingClientRect())}
          title={`${ev.clientName} · ${ev.title} · ${STATE_LABELS[ev.state]}${ev.state === 'cancelled' && ev.cancelReason ? ` · ${ev.cancelReason}` : ''}${can ? ' · Arrastra a otro día para reprogramar' : ''}`}
          aria-label={`${ev.clientName}: ${ev.title}. ${STATE_LABELS[ev.state]}${ev.state === 'completed' && ev.rpe ? `, RPE ${ev.rpe}` : ''}. Abrir menú de la sesión`}
          aria-haspopup="menu"
          draggable={can || undefined}
          {...(can ? drag.itemProps(ev) : {})}>
          <span className="cv__card-name">{ev.clientName}</span>
          {!small && <span className="cv__card-title">{ev.title}</span>}
          {!small && <span className="cv__card-state">{STATE_LABELS[ev.state]}{ev.state === 'completed' && ev.rpe ? ` · RPE ${ev.rpe}` : ''}</span>}
        </button>
      </li>
    );
  };

  const moreBtn = (d, total, hidden) => (
    <button type="button" className="cv__more" onClick={(e) => onMore(d, e.currentTarget.getBoundingClientRect())}
      aria-label={`Ver las ${total} sesiones del ${formatLongDay(d)}`}>+{hidden} más</button>
  );

  if (mode === 'list') {
    const shown = days.filter(d => range !== 'month' || (byDay.get(d)?.length && parseKey(d).getMonth() === month));
    if (shown.length === 0) return <p className="tm__state">No hay sesiones en este rango.</p>;
    return (
      <ol className="cv__list">
        {shown.map(d => (
          <li key={d} className={`cv__list-day ${d === todayKey ? 'cv__list-day--today' : ''}`}>
            <h3 className="cv__list-date">
              {d === todayKey ? 'Hoy · ' : ''}{formatLongDay(d)}
              {holidayOf?.(d) && <span className="cv__holiday"> · Festivo: {holidayOf(d).name}</span>}
            </h3>
            {(byDay.get(d) || []).length === 0
              ? <p className="tm__state tm__state--inline">Sin sesiones</p>
              : <ul className="cv__cards">{byDay.get(d).map(ev => card(ev))}</ul>}
          </li>
        ))}
      </ol>
    );
  }

  if (mode === 'month') {
    return (
      <div className={`cv__month ${fill ? 'cv__month--fill' : ''}`} style={{ '--rows': days.length / 7 }}>
        {WEEKDAYS_SHORT.map(w => <div key={w} className="cv__weekday" aria-hidden="true">{w}</div>)}
        {days.map(d => {
          const list = byDay.get(d) || [];
          const outside = parseKey(d).getMonth() !== month;
          const hidden = Math.max(0, list.length - 2);
          return (
            <section key={d} className={`${dayCls(d)} ${outside ? 'cv__day--outside' : ''}`} title={holidayTitle(d)}
              aria-label={`${formatLongDay(d)}${list.length ? `, ${list.length} sesiones` : ''}`}
              {...(draggable ? drag.dayProps(d) : {})}>
              <span className="cv__num">{parseKey(d).getDate()}</span>
              {list.length > 0 && <ul className="cv__cards">{list.slice(0, 2).map(ev => card(ev, true))}</ul>}
              {hidden > 0 && moreBtn(d, list.length, hidden)}
            </section>
          );
        })}
      </div>
    );
  }

  const cap = range === '3d' ? 8 : 5;
  return (
    <div ref={gridRef} className={`cv__cols ${fill ? 'cv__cols--fill' : ''}`} style={{ '--cols': days.length }}>
      {days.map(d => {
        const list = byDay.get(d) || [];
        const max = fill ? (fits[d] ?? list.length) : cap;
        const hiddenCount = Math.max(0, list.length - max);
        const [wd] = [WEEKDAYS_SHORT[dow(d)]];
        return (
          <section key={d} className={dayCls(d)} title={holidayTitle(d)}
            aria-label={`${formatLongDay(d)}${list.length ? `, ${list.length} sesiones` : ''}`}
            {...(draggable ? drag.dayProps(d) : {})}>
            <header className="cv__head">
              <span className="cv__wd">{wd}</span>
              <span className="cv__num">{parseKey(d).getDate()}</span>
              {d === todayKey && <span className="cv__today-pill">Hoy</span>}
              {holidayOf?.(d) && <span className="cv__holiday-tag">{holidayOf(d).name}</span>}
            </header>
            {list.length > 0 && (
              <ul className="cv__cards" data-day={d}>
                {fill ? list.map((ev, i) => card(ev, false, i >= max)) : list.slice(0, max).map(ev => card(ev))}
              </ul>
            )}
            {hiddenCount > 0 && moreBtn(d, list.length, hiddenCount)}
          </section>
        );
      })}
    </div>
  );
}
