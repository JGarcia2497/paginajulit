import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import FilterSelect from '../ui/FilterSelect';
import { SESSION_STATES, SESSION_STATE_ORDER } from '../../utils/sessionStatus';
import { clientInGroup, groupDisplayName, buildGroupOptions } from '../../utils/clientGroups';
import { formatShortDay, parseKey } from './todayUtils';

const WEEKDAY_INITIALS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const dow = (key) => (parseKey(key).getDay() + 6) % 7; // 0 = lunes

function normalize(t) {
  return (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/* Próximas semanas (pantalla Hoy): una línea de días por cliente activo,
   de hoy a 27 días después. Cada sesión es un punto del color de su estado
   (pulsarlo abre su menú); pulsar un día vacío abre "Asignar sesión" con
   ese cliente y ese día. Los que no tienen nada en esos 28 días salen
   primero, con el nombre en gris y un solo aviso en su fila.
   Fines de semana en gris muy suave, festivos en rojo suave, hoy con una
   línea índigo y el inicio de cada semana con una línea algo más oscura. */
export default function WeeksTracker({
  state, error, planning, groups = [], subgroups = [], holidayOf, todayKey,
  onOpenSession, onAssign, onRetry,
}) {
  const [groupId, setGroupId] = useState(null);
  const [query, setQuery] = useState('');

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

  const dayClass = (d) => [
    dow(d) >= 5 ? 'wt__d--weekend' : '',
    holidayOf?.(d) ? 'wt__d--holiday' : '',
    dow(d) === 0 ? 'wt__d--monday' : '',
    d === todayKey ? 'wt__d--today' : '',
  ].join(' ');

  let body;
  if (state === 'loading' && !planning) {
    body = <p className="wt__state" role="status">Cargando…</p>;
  } else if (state === 'error') {
    body = (
      <div className="wt__state wt__state--error" role="alert">
        <p>No se pudo cargar. {error}</p>
        <button type="button" className="el__btn el__btn--ghost" onClick={onRetry}>Reintentar</button>
      </div>
    );
  } else if (rows.length === 0) {
    body = <p className="wt__state">{planning?.rows.length ? 'Ningún cliente coincide con el filtro.' : 'No hay clientes activos.'}</p>;
  } else {
    body = (
      <div className="wt__scroll">
        <table className="wt__table">
          <thead>
            <tr>
              <th scope="col" className="wt__corner">Cliente</th>
              {planning.days.map(d => {
                const hol = holidayOf?.(d);
                return (
                  <th
                    key={d}
                    scope="col"
                    className={`wt__head ${dayClass(d)}`}
                    title={hol ? `Festivo: ${hol.name}${hol.tentative ? ' (pendiente de confirmar)' : ''}` : formatShortDay(d)}
                    aria-label={`${formatShortDay(d)}${hol ? `, festivo: ${hol.name}` : ''}`}
                  >
                    <span className="wt__head-num">{parseKey(d).getDate()}</span>
                    <span className="wt__head-ini" aria-hidden="true">{WEEKDAY_INITIALS[dow(d)]}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => {
              const empty = r.total === 0;
              return (
                <tr key={r.client.id} className={empty ? 'wt__row--empty' : undefined}>
                  <th scope="row" className="wt__client">
                    <Link className="wt__client-name" to={`/coach/clients?cliente=${encodeURIComponent(r.client.id)}`} title={r.name}>
                      {r.name}
                    </Link>
                    {r.program && (
                      <span className="wt__client-prog" title={`${r.program.name} · hasta el ${formatShortDay(r.program.end)}`}>{r.program.name}</span>
                    )}
                  </th>
                  {planning.days.map((d, i) => {
                    const list = r.byDay.get(d) || [];
                    const hol = holidayOf?.(d);
                    const notice = empty && i === 0;
                    return (
                      <td key={d} className={`wt__cell ${dayClass(d)}`}>
                        {notice && (
                          <span className="wt__nothing">
                            Nada programado ·{' '}
                            <button type="button" className="wt__nothing-btn" onClick={() => onAssign(r.client.id, todayKey)}
                              aria-label={`Asignar sesión a ${r.name}`}>
                              Asignar
                            </button>
                          </span>
                        )}
                        {list.length > 0 && (
                          <span className="wt__dots">
                            {list.map(s => {
                              const st = SESSION_STATES[s.state];
                              return (
                                <button
                                  key={s.id}
                                  type="button"
                                  className={`wt__dot wt__dot--${s.state}`}
                                  style={{ '--state-color': st?.color }}
                                  onClick={(e) => onOpenSession(s, e.currentTarget.getBoundingClientRect())}
                                  title={`${s.title} · ${st?.label || ''}`}
                                  aria-label={`${r.name}, ${formatShortDay(d)}: ${s.title}, ${st?.label || ''}`}
                                />
                              );
                            })}
                          </span>
                        )}
                        {list.length === 0 && !notice && (
                          <button
                            type="button"
                            className="wt__add"
                            onClick={() => onAssign(r.client.id, d)}
                            aria-label={`Asignar sesión a ${r.name} el ${formatShortDay(d)}${hol ? ` (festivo: ${hol.name})` : ''}`}
                            title={`Asignar sesión el ${formatShortDay(d)}${hol ? ` · Festivo: ${hol.name}` : ''}`}
                          >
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
      </div>

      {body}

      {planning && rows.length > 0 && (
        <ul className="wt__legend" aria-label="Leyenda">
          {SESSION_STATE_ORDER.map(k => (
            <li key={k}><span className="wt__legend-dot" style={{ background: SESSION_STATES[k].color }} aria-hidden="true" />{SESSION_STATES[k].label}</li>
          ))}
          <li><span className="wt__legend-box wt__legend-box--holiday" aria-hidden="true" />Festivo</li>
          <li><span className="wt__legend-box wt__legend-box--weekend" aria-hidden="true" />Fin de semana</li>
          <li><span className="wt__legend-line" aria-hidden="true" />Hoy</li>
        </ul>
      )}
    </section>
  );
}
