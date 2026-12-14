import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import DayPopover from './DayPopover';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SESSION_STATES, SESSION_STATE_ORDER, isReschedulable } from '../../utils/sessionStatus';
import { WEEKDAYS_SHORT, visibleDays, eventState, STATE_LABELS, formatMonth, formatShortDay, formatLongDay, parseKey } from '../today/todayUtils';
import './SessionCalendar.css';
import { SessionKindIcon } from '../ui/SessionKind';

/* Calendario de sesiones de todos los deportistas (Hoy y Agenda).
   Semana o mes, flechas y botón Hoy. Cada sesión es un chip (deportista,
   sesión y estado) con la barrita del color de su estado; al pulsarlo se
   llama a onEventClick(ev, rect) para abrir el menú de la sesión.
   - draggable: las sesiones que se pueden reprogramar se arrastran a otro
     día (onDropEvent(ev, díaNuevo)).
   - asList: en el móvil se pinta como lista por días.
   - holidayOf(díaClave): festivo de ese día; se pinta con fondo rojo muy
     suave y su nombre al pasar el ratón.
   - fill: ocupa todo el alto de su contenedor (Agenda). Cada día enseña las
     sesiones que le caben y el resto en "+N más", que abre el día entero.
     Sin fill, el mes enseña 3 por día y la semana todas. */
export default function SessionCalendar({
  anchor, view, todayKey, events, status, error,
  onPrev, onNext, onToday, onViewChange, onEventClick, onRetry, asList,
  draggable = false, onDropEvent, holidayOf, fill = false,
}) {
  const days = useMemo(() => visibleDays(anchor, view), [anchor, view]);
  const currentMonth = anchor.getMonth();
  const [dragId, setDragId] = useState(null);
  const [dropDay, setDropDay] = useState(null);
  const [openDay, setOpenDay] = useState(null); // { day, rect }
  const gridRef = useRef(null);
  // Con fill: cuántas sesiones caben en cada día (se mide tras pintar).
  const [fits, setFits] = useState({});

  // Eventos visibles agrupados por día.
  const { byDay, byId } = useMemo(() => {
    const map = new Map();
    const ids = new Map();
    for (const ev of events) {
      const state = eventState(ev, todayKey);
      if (!state) continue;
      const item = { ...ev, state };
      ids.set(ev.id, item);
      if (!map.has(ev.date)) map.set(ev.date, []);
      map.get(ev.date).push(item);
    }
    for (const list of map.values()) {
      // Canceladas al final; el resto por nombre del deportista.
      list.sort((a, b) => (a.state === 'cancelled') - (b.state === 'cancelled')
        || (a.clientName || '').localeCompare(b.clientName || '', 'es'));
    }
    return { byDay: map, byId: ids };
  }, [events, todayKey]);

  const title = view === 'week'
    ? `Semana del ${formatShortDay(days[0])}`
    : formatMonth(anchor);

  const isCurrentRange = view === 'week'
    ? days.includes(todayKey)
    : parseKey(todayKey).getMonth() === currentMonth && parseKey(todayKey).getFullYear() === anchor.getFullYear();

  const canDrag = (ev) => draggable && ev.type === 'workout' && isReschedulable(ev.status);

  const chip = (ev, hidden = false) => (
    <li key={ev.id} className={hidden ? 'tcal__chip-li--hidden' : undefined} aria-hidden={hidden || undefined}>
      <button
        type="button"
        className={`tcal__chip tcal__chip--${ev.state} ${dragId === ev.id ? 'tcal__chip--dragging' : ''}`}
        style={{ '--state-color': SESSION_STATES[ev.state].color }}
        onClick={(e) => { setOpenDay(null); onEventClick(ev, e.currentTarget.getBoundingClientRect()); }}
        tabIndex={hidden ? -1 : undefined}
        draggable={canDrag(ev)}
        onDragStart={canDrag(ev) ? (e) => {
          e.dataTransfer.setData('text/plain', ev.id);
          e.dataTransfer.effectAllowed = 'move';
          setDragId(ev.id);
        } : undefined}
        onDragEnd={() => { setDragId(null); setDropDay(null); }}
        title={`${ev.clientName} · ${ev.title}${ev.state === 'cancelled' && ev.cancelReason ? ` · Cancelada: ${ev.cancelReason}` : ''}${canDrag(ev) ? ' · Arrastra a otro día para reprogramar' : ''}`}
        aria-label={`${ev.clientName}: ${ev.title}. ${STATE_LABELS[ev.state]}${ev.state === 'completed' && ev.rpe ? `, RPE ${ev.rpe}` : ''}. Abrir menú de la sesión`}
        aria-haspopup="menu"
      >
        <span className="tcal__chip-name">{ev.clientName}</span>
        <span className="tcal__chip-title">
          {ev.kind && <SessionKindIcon kind={ev.kind} size={11} className="tcal__chip-kind" />}
          {ev.title}
        </span>
        <span className="tcal__chip-state">
          {STATE_LABELS[ev.state]}{ev.state === 'completed' && ev.rpe ? ` · RPE ${ev.rpe}` : ''}
        </span>
      </button>
    </li>
  );

  // Soltar una sesión en un día.
  const dropProps = (d) => (!draggable ? {} : {
    onDragOver: (e) => {
      if (!dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dropDay !== d) setDropDay(d);
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setDropDay(prev => (prev === d ? null : prev));
    },
    onDrop: (e) => {
      e.preventDefault();
      const ev = byId.get(e.dataTransfer.getData('text/plain') || dragId);
      setDragId(null);
      setDropDay(null);
      if (ev && ev.date !== d && onDropEvent) onDropEvent(ev, d);
    },
  });

  // Medir qué sesiones caben en cada día. Las que no, se quedan pintadas
  // pero invisibles (ocupan su sitio), así la medida no depende de cuántas
  // se ven ahora y no hay saltos al redimensionar.
  const gridMode = !asList && status !== 'error' && !(status === 'loading' && events.length === 0);
  useLayoutEffect(() => {
    if (!fill || !gridMode) return undefined;
    const grid = gridRef.current;
    if (!grid) return undefined;
    const measure = () => {
      const next = {};
      grid.querySelectorAll('[data-day]').forEach(ul => {
        const items = [...ul.children].filter(li => !li.classList.contains('tcal__more-li'));
        const h = ul.clientHeight;
        next[ul.dataset.day] = items.filter(li => li.offsetTop + li.offsetHeight <= h + 1).length;
      });
      setFits(prev => {
        const same = Object.keys(next).length === Object.keys(prev).length
          && Object.entries(next).every(([d, k]) => prev[d] === k);
        return same ? prev : next;
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    return () => ro.disconnect();
  }, [fill, gridMode, byDay, view, days]);

  // "+N más": abre el día con todas sus sesiones. En la Agenda va junto al
  // número del día para no quitar sitio a las sesiones.
  const moreBtn = (d, total, hidden) => (
    <button
      type="button"
      className="tcal__more"
      onClick={(e) => setOpenDay({ day: d, rect: e.currentTarget.getBoundingClientRect() })}
      aria-label={`Ver las ${total} sesiones del ${formatLongDay(d)}`}
    >
      +{hidden} más
    </button>
  );

  let body;
  if (status === 'loading' && events.length === 0) {
    body = <p className="tcal__state" role="status">Cargando calendario…</p>;
  } else if (status === 'error') {
    body = (
      <div className="tcal__state tcal__state--error" role="alert">
        <p>No se pudo cargar el calendario. {error}</p>
        <button type="button" className="el__btn el__btn--ghost" onClick={onRetry}>Reintentar</button>
      </div>
    );
  } else if (asList) {
    const withEvents = days.filter(d => byDay.has(d) && (view === 'week' || parseKey(d).getMonth() === currentMonth));
    body = withEvents.length === 0 ? (
      <p className="tcal__state">No hay sesiones {view === 'week' ? 'esta semana' : 'este mes'}.</p>
    ) : (
      <ol className="tcal__list">
        {withEvents.map(d => (
          <li key={d} className={`tcal__list-day ${d === todayKey ? 'tcal__list-day--today' : ''}`}>
            <h3 className="tcal__list-date">
              {d === todayKey ? 'Hoy · ' : ''}{formatLongDay(d)}
              {holidayOf?.(d) && <span className="tcal__holiday-name"> · Festivo: {holidayOf(d).name}</span>}
            </h3>
            <ul className="tcal__chips">
              {byDay.get(d).map(ev => chip(ev))}
            </ul>
          </li>
        ))}
      </ol>
    );
  } else {
    body = (
      <div ref={gridRef} className={`tcal__grid tcal__grid--${view}`} style={{ '--tcal-rows': days.length / 7 }}>
        {WEEKDAYS_SHORT.map(w => <div key={w} className="tcal__weekday" aria-hidden="true">{w}</div>)}
        {days.map(d => {
          const list = byDay.get(d) || [];
          const holiday = holidayOf?.(d) || null;
          const outside = view === 'month' && parseKey(d).getMonth() !== currentMonth;
          // Cuántas se ven: con fill, las que caben (medidas); sin fill,
          // 3 en el mes y todas en la semana.
          const max = fill ? (fits[d] ?? list.length) : (view === 'month' ? 3 : Infinity);
          const hiddenCount = Math.max(0, list.length - max);
          return (
            <section
              key={d}
              className={[
                'tcal__day',
                d === todayKey ? 'tcal__day--today' : '',
                outside ? 'tcal__day--outside' : '',
                dropDay === d ? 'tcal__day--drop' : '',
                holiday ? 'tcal__day--holiday' : '',
              ].join(' ')}
              title={holiday ? `Festivo: ${holiday.name}${holiday.tentative ? ' (pendiente de confirmar)' : ''}` : undefined}
              aria-label={`${formatLongDay(d)}${holiday ? `, festivo: ${holiday.name}` : ''}${list.length ? `, ${list.length} sesiones` : ''}`}
              {...dropProps(d)}
            >
              <span className="tcal__day-num">
                <span className="tcal__day-n">{parseKey(d).getDate()}</span>
                {holiday && <span className="tcal__holiday-tag">{holiday.name}</span>}
                {d === todayKey ? <span className="tcal__today-pill">Hoy</span> : null}
                {fill && hiddenCount > 0 && moreBtn(d, list.length, hiddenCount)}
              </span>
              {(list.length > 0 || fill) && (
                <ul className="tcal__chips" data-day={d}>
                  {fill
                    ? list.map((ev, i) => chip(ev, i >= max))
                    : list.slice(0, max).map(ev => chip(ev))}
                  {!fill && hiddenCount > 0 && <li className="tcal__more-li">{moreBtn(d, list.length, hiddenCount)}</li>}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`tcal ${fill ? 'tcal--fill' : ''}`}>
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

      {openDay && (
        <DayPopover
          day={openDay.day}
          rect={openDay.rect}
          holiday={holidayOf?.(openDay.day) || null}
          onClose={() => setOpenDay(null)}
        >
          <ul className="tcal__chips">{(byDay.get(openDay.day) || []).map(ev => chip(ev))}</ul>
        </DayPopover>
      )}

      <ul className="tcal__legend" aria-label="Leyenda">
        {SESSION_STATE_ORDER.map(k => (
          <li key={k}><span className="tcal__dot" style={{ background: SESSION_STATES[k].color }} aria-hidden="true" />{SESSION_STATES[k].label}</li>
        ))}
        {holidayOf && <li><span className="tcal__dot tcal__dot--holiday" aria-hidden="true" />Festivo</li>}
      </ul>
    </div>
  );
}
