import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { SESSION_STATES } from '../../utils/sessionStatus';
import MessageButtons from '../ui/MessageButtons';
import { formatShortDay, parseKey, STATE_LABELS } from '../today/todayUtils';

const INITIALS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const dow = (key) => (parseKey(key).getDay() + 6) % 7; // 0 = lunes

/* Vista "Clientes" (planner): una fila por cliente. En 3 y 7 días cada celda lista
   las sesiones como chips con su nombre; en Mes (28 días) cada sesión es un
   punto del color de su estado. Pulsar una celda vacía abre "Asignar sesión"
   con ese cliente y ese día. Los clientes sin nada en el rango salen primero,
   en gris y con un aviso. Primera columna y cabecera fijas al hacer scroll. */
export default function PlannerView({
  days, rows, compact, todayKey, holidayOf, fill, draggable, drag, onOpen, onAssign, status, error, onRetry,
}) {
  const scrollRef = useRef(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const check = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 2);
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => { el.removeEventListener('scroll', check); ro.disconnect(); };
  }, [rows, days, status, compact]);

  if (status === 'error') {
    return (
      <div className="tm__state tm__state--error" role="alert">
        <p>No se pudo cargar el calendario. {error}</p>
        <button type="button" className="el__btn el__btn--ghost" onClick={onRetry}>Reintentar</button>
      </div>
    );
  }
  if (status === 'loading' && rows === null) return <p className="tm__state" role="status">Cargando calendario…</p>;
  if (!rows || rows.length === 0) return <p className="tm__state">Ningún cliente coincide con el filtro.</p>;

  const dayClass = (d) => [
    dow(d) >= 5 ? 'tm__d--weekend' : '',
    holidayOf?.(d) ? 'tm__d--holiday' : '',
    compact && dow(d) === 0 ? 'tm__d--monday' : '',
    d === todayKey ? 'tm__d--today' : '',
  ].filter(Boolean).join(' ');

  const holidayTitle = (d) => {
    const h = holidayOf?.(d);
    return h ? `Festivo: ${h.name}${h.tentative ? ' (pendiente de confirmar)' : ''}` : '';
  };

  return (
    <div className={`tm__scrollwrap ${more ? 'tm__scrollwrap--more' : ''}`}>
    <div ref={scrollRef} className="tm__scroll">
      <table className={`pv ${compact ? 'pv--compact' : ''} ${fill ? 'pv--fill' : ''}`}>
        <thead>
          <tr>
            <th scope="col" className="pv__corner">Cliente</th>
            {days.map(d => (
              <th key={d} scope="col" className={`pv__head ${dayClass(d)}`}
                title={holidayTitle(d) || formatShortDay(d)}
                aria-label={`${formatShortDay(d)}${holidayOf?.(d) ? `, festivo: ${holidayOf(d).name}` : ''}`}>
                {compact ? (
                  <>
                    <span className="pv__head-num">{parseKey(d).getDate()}</span>
                    <span className="pv__head-ini" aria-hidden="true">{INITIALS[dow(d)]}</span>
                  </>
                ) : (
                  <>
                    <span className="pv__head-ini">{WEEKDAYS[dow(d)]}</span>
                    <span className="pv__head-num">{parseKey(d).getDate()}</span>
                  </>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const empty = r.total === 0;
            return (
              <tr key={r.client.id} className={empty ? 'pv__row--empty' : undefined}>
                <th scope="row" className="pv__client">
                  <Link className="pv__client-name" to={`/coach/clients?cliente=${encodeURIComponent(r.client.id)}`} title={r.name}>{r.name}</Link>
                  {empty ? (
                    <>
                    <span className="pv__nothing">
                      Nada programado ·{' '}
                      <button type="button" className="pv__nothing-btn" onClick={() => onAssign(r.client.id, days[0])} aria-label={`Asignar sesión a ${r.name}`}>Asignar</button>
                    </span>
                    <MessageButtons client={r.client} template="free" compact className="pv__msg" />
                    </>
                  ) : r.program && <span className="pv__client-prog" title={`${r.program.name} · hasta el ${formatShortDay(r.program.end)}`}>{r.program.name}</span>}
                </th>
                {days.map((d) => {
                  const list = r.byDay.get(d) || [];
                  const notice = false;
                  return (
                    <td key={d} className={`pv__cell ${dayClass(d)} ${drag?.overKey === `${r.client.id}|${d}` ? 'pv__cell--drop' : ''}`}
                      title={holidayTitle(d) || undefined}
                      {...(draggable ? drag.cellProps(r.client.id, d) : {})}>
                      {list.length > 0 ? (
                        <ul className={compact ? 'pv__dots' : 'pv__chips'}>
                          {list.map(s => {
                            const st = SESSION_STATES[s.state];
                            const can = draggable && drag.canDrag(s);
                            const label = `${r.name}, ${formatShortDay(d)}: ${s.title}, ${STATE_LABELS[s.state]}`;
                            return (
                              <li key={s.id}>
                                <button type="button"
                                  className={`${compact ? 'pv__dot' : 'pv__chip'} pv__s--${s.state}`}
                                  style={{ '--state-color': st?.color }}
                                  onClick={(e) => onOpen(s, e.currentTarget.getBoundingClientRect())}
                                  title={`${s.title} · ${st?.label || ''}${can ? ' · Arrastra a otro día para reprogramar' : ''}`}
                                  aria-label={`${label}. Abrir menú de la sesión`} aria-haspopup="menu"
                                  draggable={can || undefined}
                                  {...(can ? drag.itemProps(s) : {})}>
                                  {!compact && <span className="pv__chip-title">{s.title}</span>}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (!notice || compact) && (
                        <button type="button" className="pv__add" onClick={() => onAssign(r.client.id, d)}
                          aria-label={`Asignar sesión a ${r.name} el ${formatShortDay(d)}${holidayOf?.(d) ? ` (festivo: ${holidayOf(d).name})` : ''}`}
                          title={`Asignar sesión el ${formatShortDay(d)}`}>
                          <Plus size={12} strokeWidth={2.5} aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </div>
  );
}
