import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarRange, LayoutGrid, Plus, Search, X } from 'lucide-react';
import FilterSelect from '../ui/FilterSelect';
import { useStoredState } from '../../hooks/useStoredState';
import { SESSION_STATES } from '../../utils/sessionStatus';
import { clientInGroup, groupDisplayName, buildGroupOptions } from '../../utils/clientGroups';
import { formatShortDay, parseKey, addDaysKey } from './todayUtils';

const fmtDay = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
const WEEKDAY_INITIALS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function normalize(t) {
  return (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const weekLabel = (start) => `${fmtDay.format(parseKey(start))} – ${fmtDay.format(parseKey(addDaysKey(start, 6)))}`;

/* Seguimiento de las próximas semanas (pantalla Hoy): semana actual y las 3
   siguientes, una fila por cliente activo con su programa en curso.
   Dos vistas (se recuerda la última):
   - Cuadrícula cliente × semana: hechas/programadas y un punto por sesión.
     Semanas vacías en rojo suave. Al pulsar una casilla, la semana de ese
     cliente: sus sesiones (cada una abre su menú) y "Asignar sesión".
   - Línea de tiempo día a día: un punto por sesión; un día vacío asigna.
   Festivos marcados en la cabecera. */
export default function WeeksTracker({
  state, error, planning, groups = [], subgroups = [], holidayOf, todayKey,
  onOpenSession, onAssign, onRetry,
}) {
  const [view, setView] = useStoredState('julit.hoy.seguimiento.vista', 'grid');
  const [groupId, setGroupId] = useState(null);
  const [query, setQuery] = useState('');
  const [weekPop, setWeekPop] = useState(null); // { row, week, rect }

  const groupOptions = useMemo(() => buildGroupOptions(groups, subgroups).map(o => ({
    value: o.id,
    label: o.isSubgroup ? groupDisplayName(o.id, groups, subgroups) : o.name,
  })), [groups, subgroups]);

  const rows = useMemo(() => {
    if (!planning) return [];
    const q = normalize(query.trim());
    return planning.rows.filter(r =>
      (!groupId || clientInGroup(r.client, groupId, subgroups))
      && (!q || normalize(r.name).includes(q)));
  }, [planning, groupId, query, subgroups]);

  const weekHolidays = (start) => Array.from({ length: 7 }, (_, i) => holidayOf?.(addDaysKey(start, i))).filter(Boolean);

  let body;
  if (state === 'loading' && !planning) {
    body = <p className="wt__state" role="status">Cargando seguimiento…</p>;
  } else if (state === 'error') {
    body = (
      <div className="wt__state wt__state--error" role="alert">
        <p>No se pudo cargar el seguimiento. {error}</p>
        <button type="button" className="el__btn el__btn--ghost" onClick={onRetry}>Reintentar</button>
      </div>
    );
  } else if (rows.length === 0) {
    body = <p className="wt__state">{planning?.rows.length ? 'Ningún cliente coincide con el filtro.' : 'No hay clientes activos.'}</p>;
  } else if (view === 'grid') {
    body = (
      <div className="wt__scroll">
        <table className="wt__table wt__table--grid">
          <thead>
            <tr>
              <th scope="col" className="wt__corner">Cliente</th>
              {planning.weekStarts.map((ws, i) => {
                const hol = weekHolidays(ws);
                return (
                  <th key={ws} scope="col" className="wt__wk-head" title={hol.length ? hol.map(h => `${formatShortDay(h.date)}: ${h.name}`).join('\n') : undefined}>
                    <span className="wt__wk-name">{i === 0 ? 'Esta semana' : `Semana ${i + 1}`}</span>
                    <span className="wt__wk-dates">
                      {weekLabel(ws)}
                      {hol.length > 0 && <span className="wt__hol-mark" aria-label={`${hol.length} festivo${hol.length > 1 ? 's' : ''}`}>{hol.length} fest.</span>}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.client.id}>
                <th scope="row" className="wt__client">
                  <span className="wt__client-name">{r.name}</span>
                  <span className="wt__client-prog" title={r.program ? `${r.program.name} · hasta el ${formatShortDay(r.program.end)}` : undefined}>
                    {r.program ? r.program.name : 'Sin programa'}
                  </span>
                </th>
                {r.weeks.map(w => {
                  const empty = w.total === 0;
                  const hasHoliday = weekHolidays(w.start).length > 0;
                  return (
                    <td key={w.start} className={`wt__cell ${empty ? 'wt__cell--empty' : ''}`}>
                      <button
                        type="button"
                        className="wt__cell-btn"
                        onClick={(e) => setWeekPop({ row: r, week: w, rect: e.currentTarget.getBoundingClientRect() })}
                        aria-label={`${r.name}, semana del ${formatShortDay(w.start)}: ${empty ? 'sin sesiones' : `${w.done} de ${w.total} hechas`}${hasHoliday ? ', con festivo' : ''}`}
                      >
                        {empty ? (
                          <span className="wt__none">Sin sesiones</span>
                        ) : (
                          <>
                            <span className="wt__count">{w.done}/{w.total}</span>
                            <span className="wt__dots" aria-hidden="true">
                              {w.sessions.slice(0, 8).map(s => (
                                <span key={s.id} className="wt__dot" style={{ background: SESSION_STATES[s.state]?.color }} />
                              ))}
                            </span>
                          </>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  } else {
    body = (
      <div className="wt__scroll">
        <table className="wt__table wt__table--line">
          <thead>
            <tr>
              <th scope="col" className="wt__corner" rowSpan={2}>Cliente</th>
              {planning.weekStarts.map((ws, i) => (
                <th key={ws} scope="colgroup" colSpan={7} className="wt__line-week">
                  {i === 0 ? 'Esta semana' : weekLabel(ws)}
                </th>
              ))}
            </tr>
            <tr>
              {planning.days.map((d, i) => {
                const hol = holidayOf?.(d);
                return (
                  <th
                    key={d}
                    scope="col"
                    className={['wt__day-head', hol ? 'wt__day--holiday' : '', d === todayKey ? 'wt__day--today' : '', i % 7 === 0 ? 'wt__day--monday' : ''].join(' ')}
                    title={hol ? `Festivo: ${hol.name}${hol.tentative ? ' (pendiente de confirmar)' : ''}` : formatShortDay(d)}
                  >
                    <span className="wt__day-ini">{WEEKDAY_INITIALS[i % 7]}</span>
                    <span className="wt__day-num">{parseKey(d).getDate()}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.client.id}>
                <th scope="row" className="wt__client">
                  <span className="wt__client-name">{r.name}</span>
                  <span className="wt__client-prog">{r.program ? r.program.name : 'Sin programa'}</span>
                </th>
                {planning.days.map((d, i) => {
                  const list = r.byDay.get(d) || [];
                  const hol = holidayOf?.(d);
                  const weekEmpty = r.weeks[Math.floor(i / 7)].total === 0;
                  return (
                    <td
                      key={d}
                      className={['wt__dcell', hol ? 'wt__day--holiday' : '', weekEmpty && !hol ? 'wt__cell--empty' : '', d === todayKey ? 'wt__day--today' : '', i % 7 === 0 ? 'wt__day--monday' : ''].join(' ')}
                    >
                      {list.length > 0 ? (
                        <span className="wt__dcell-list">
                          {list.map(s => (
                            <button
                              key={s.id}
                              type="button"
                              className={`wt__dsess wt__dsess--${s.state}`}
                              style={{ '--state-color': SESSION_STATES[s.state]?.color }}
                              onClick={(e) => onOpenSession(s, e.currentTarget.getBoundingClientRect())}
                              title={`${s.title} · ${SESSION_STATES[s.state]?.label}`}
                              aria-label={`${r.name}, ${formatShortDay(d)}: ${s.title}, ${SESSION_STATES[s.state]?.label}`}
                            />
                          ))}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="wt__dadd"
                          onClick={() => onAssign(r.client.id, d)}
                          aria-label={`Asignar sesión a ${r.name} el ${formatShortDay(d)}${hol ? ` (festivo: ${hol.name})` : ''}`}
                          title={`Asignar sesión el ${formatShortDay(d)}`}
                        >
                          <Plus size={12} strokeWidth={2.5} aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className="wt" aria-labelledby="wt-title">
      <div className="wt__bar">
        <h2 id="wt-title" className="wt__title">Próximas semanas</h2>
        <div className="wt__filters">
          {groupOptions.length > 0 && (
            <FilterSelect
              value={groupId}
              onChange={setGroupId}
              options={groupOptions}
              placeholder="Grupo"
              ariaLabel="Filtrar por grupo"
              searchPlaceholder="Buscar grupo…"
              size="sm"
            />
          )}
          <label className="wt__search">
            <Search size={14} strokeWidth={2.25} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Buscar cliente"
              aria-label="Buscar cliente"
            />
          </label>
        </div>
        <div className="wt__views" role="group" aria-label="Vista del seguimiento">
          <button type="button" className={`wt__view ${view === 'grid' ? 'wt__view--active' : ''}`} aria-pressed={view === 'grid'} onClick={() => setView('grid')} title="Cuadrícula cliente × semana">
            <LayoutGrid size={15} strokeWidth={2} aria-hidden="true" /> Semanas
          </button>
          <button type="button" className={`wt__view ${view === 'line' ? 'wt__view--active' : ''}`} aria-pressed={view === 'line'} onClick={() => setView('line')} title="Línea de tiempo día a día">
            <CalendarRange size={15} strokeWidth={2} aria-hidden="true" /> Días
          </button>
        </div>
      </div>

      {body}

      {weekPop && (
        <WeekPopover
          {...weekPop}
          holidays={weekHolidays(weekPop.week.start)}
          onClose={() => setWeekPop(null)}
          onOpenSession={(s, rect) => { setWeekPop(null); onOpenSession(s, rect); }}
          onAssign={() => {
            setWeekPop(null);
            const first = weekPop.week.start < todayKey ? todayKey : weekPop.week.start;
            onAssign(weekPop.row.client.id, first);
          }}
        />
      )}
    </section>
  );
}

/* Semana de un cliente: sus sesiones y "Asignar sesión". */
function WeekPopover({ row, week, rect, holidays, onClose, onOpenSession, onAssign }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: -9999, top: -9999 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(300, vw - 16);
    let left = Math.min(Math.max(8, rect.left), vw - w - 8);
    let top = rect.bottom + 4;
    if (top + el.offsetHeight > vh - 8) top = Math.max(8, rect.top - el.offsetHeight - 4);
    setPos({ left, top, width: w });
  }, [rect]);

  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    const onDown = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [onClose]);

  return createPortal(
    <div ref={ref} className="smenu wt__pop" style={pos} role="dialog" aria-label={`${row.name}, semana del ${formatShortDay(week.start)}`}>
      <div className="smenu__head">
        <div className="smenu__who">
          <span className="smenu__client">{row.name}</span>
          <span className="smenu__meta">Semana {weekLabel(week.start)} · {week.done}/{week.total} hechas</span>
        </div>
        <button type="button" className="smenu__close" onClick={onClose} aria-label="Cerrar">
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
      {holidays.length > 0 && (
        <p className="wt__pop-hol">Festivo: {holidays.map(h => `${formatShortDay(h.date)} ${h.name}`).join(' · ')}</p>
      )}
      <div className="smenu__items">
        {week.sessions.length === 0 && <p className="wt__pop-empty">Sin sesiones esta semana.</p>}
        {week.sessions.map(s => (
          <button key={s.id} type="button" className={`smenu__item wt__pop-sess wt__pop-sess--${s.state}`} onClick={(e) => onOpenSession(s, e.currentTarget.getBoundingClientRect())}>
            <span className="smenu__dot" style={{ background: SESSION_STATES[s.state]?.color }} aria-hidden="true" />
            <span className="wt__pop-date">{formatShortDay(s.date)}</span>
            <span className="wt__pop-title">{s.title}</span>
          </button>
        ))}
        <button type="button" className="smenu__item wt__pop-assign" onClick={onAssign}>
          <Plus size={16} strokeWidth={2.25} aria-hidden="true" /> Asignar sesión
        </button>
      </div>
    </div>,
    document.body
  );
}
