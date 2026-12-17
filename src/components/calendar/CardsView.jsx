import { SESSION_STATES } from '../../utils/sessionStatus';
import { WEEKDAYS_SHORT, formatLongDay, parseKey, STATE_LABELS } from '../today/todayUtils';

const MONTH_MAX = 4;
const dow = (key) => (parseKey(key).getDay() + 6) % 7;

/* Vista Tarjetas: una columna por día (3 y 7 días) con las sesiones de todos
   los clientes como tarjetas; en Mes, la rejilla del mes natural con hasta 2
   sesiones por día ("+N más" abre el día); en el móvil, una lista por días.
   En 3 y 7 días las columnas tienen alto fijo y comparten un solo scroll
   vertical (la cabecera de cada día queda fija), sin "+N más". */
export default function CardsView({
  days, byDay, mode, range, todayKey, holidayOf, fill, draggable, drag, onOpen, onMore, month, status, error, onRetry,
}) {
  const loading = status === 'loading' && byDay === null;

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

  const card = (ev, small = false) => {
    const st = SESSION_STATES[ev.state];
    const can = draggable && drag.canDrag(ev);
    return (
      <li key={ev.id}>
        <button type="button" className={`cv__card cv__card--${ev.state} ${small ? 'cv__card--small' : ''}`}
          style={{ '--state-color': st?.color }}
          onClick={(e) => onOpen(ev, e.currentTarget.getBoundingClientRect())}
          title={`${ev.clientName} · ${ev.title} · ${STATE_LABELS[ev.state]}${ev.state === 'cancelled' && ev.cancelReason ? ` · ${ev.cancelReason}` : ''}${can ? ' · Arrastra a otro día para reprogramar' : ''}`}
          aria-label={`${ev.clientName}: ${ev.title}. ${STATE_LABELS[ev.state]}${ev.state === 'completed' && ev.rpe ? `, RPE ${ev.rpe}` : ''}. Abrir menú de la sesión`}
          aria-haspopup="menu"
          draggable={can || undefined}
          {...(can ? drag.itemProps(ev) : {})}>
          <span className="cv__card-name">{ev.clientName}</span>
          {!small && (
            <span className="cv__card-sub">
              <span className="cv__card-title">{ev.title}</span>
              <span className="cv__card-state">{" · "}{STATE_LABELS[ev.state]}{ev.state === 'completed' && ev.rpe ? ` · RPE ${ev.rpe}` : ''}</span>
            </span>
          )}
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
          const hidden = Math.max(0, list.length - MONTH_MAX);
          return (
            <section key={d} className={`${dayCls(d)} ${outside ? 'cv__day--outside' : ''}`} title={holidayTitle(d)}
              aria-label={`${formatLongDay(d)}${list.length ? `, ${list.length} sesiones` : ''}`}
              {...(draggable ? drag.dayProps(d) : {})}>
              <span className="cv__num">{parseKey(d).getDate()}</span>
              {list.length > 0 && <ul className="cv__cards">{list.slice(0, MONTH_MAX).map(ev => card(ev, true))}</ul>}
              {hidden > 0 && moreBtn(d, list.length, hidden)}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`cv__cols ${fill ? 'cv__cols--fill' : ''}`} style={{ '--cols': days.length }}>
      {days.map(d => {
        const list = byDay.get(d) || [];
        return (
          <section key={d} className={dayCls(d)} title={holidayTitle(d)}
            aria-label={`${formatLongDay(d)}${list.length ? `, ${list.length} sesiones` : ''}`}
            {...(draggable ? drag.dayProps(d) : {})}>
            <header className="cv__head">
              <span className="cv__wd">{WEEKDAYS_SHORT[dow(d)]}</span>
              <span className="cv__num">{parseKey(d).getDate()}</span>
              {d === todayKey && <span className="cv__today-pill">Hoy</span>}
              {holidayOf?.(d) && <span className="cv__holiday-tag">{holidayOf(d).name}</span>}
            </header>
            {list.length > 0 && <ul className="cv__cards">{list.map(ev => card(ev))}</ul>}
          </section>
        );
      })}
    </div>
  );
}
