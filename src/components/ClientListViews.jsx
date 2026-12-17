import { ChevronUp, ChevronDown } from 'lucide-react';
import ClientStateChip from './ui/ClientStateChip';
import { clientStateOf } from '../utils/clientState';
import { nextSessionLabel } from '../utils/clientsOverview';
import './ClientListViews.css';

/* Las dos vistas de la pantalla Clientes: tarjetas pequeñas y lista con
   cabecera fija y columnas ordenables. La barrita de la izquierda es verde si
   el deportista tiene sesiones por delante y naranja si no tiene ninguna
   programada (mientras llegan los datos, gris). */

export const fullName = (c) => `${c.firstName || ''} ${c.lastName || ''}`.trim();

export function initialsOf(c) {
  return `${(c.firstName || '')[0] || ''}${(c.lastName || '')[0] || ''}`.toUpperCase() || '?';
}

function barColor(info) {
  if (!info) return 'var(--gray-300)';
  return info.nextDate ? 'var(--green)' : 'var(--orange)';
}

export function ClientAvatar({ client, size = 32 }) {
  return client.image ? (
    <img src={client.image} alt="" className="cv__avatar" style={{ width: size, height: size }} />
  ) : (
    <span className="cv__avatar cv__avatar--initials" style={{ width: size, height: size, fontSize: size <= 32 ? 12 : 14 }} aria-hidden="true">
      {initialsOf(client)}
    </span>
  );
}

export function ClientCards({ clients, overview, groupNames, onOpen }) {
  return (
    <ul className="cv__cards" aria-label="Clientes">
      {clients.map(c => {
        const info = overview?.[String(c.id)] || (overview ? {} : null);
        const next = overview ? (info?.nextDate ? nextSessionLabel(info.nextDate) : 'Sin sesión') : '';
        const names = groupNames(c);
        const chip = names.length ? `${names[0]}${names.length > 1 ? ` +${names.length - 1}` : ''}` : '';
        return (
          <li key={c.id}>
            <button type="button" className="cv__card" onClick={() => onOpen(c.id)} aria-label={`Abrir la ficha de ${fullName(c)}`}>
              <span className="cv__bar" style={{ background: barColor(overview ? info : null) }} aria-hidden="true" />
              <ClientAvatar client={c} size={36} />
              <span className="cv__card-text">
                <span className="cv__card-name">{fullName(c)}</span>
                {(chip || next || clientStateOf(c) !== 'active') && (
                  <span className="cv__card-sub">
                    <ClientStateChip client={c} />
                    {chip && <span className="cv__chip" title={names.join(', ')}>{chip}</span>}
                    {next && <span className="cv__card-next">{next}</span>}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const COLUMNS = [
  { key: 'name', label: 'Cliente' },
  { key: 'group', label: 'Grupo' },
  { key: 'program', label: 'Programa' },
  { key: 'next', label: 'Próxima sesión' },
  { key: 'adherence', label: 'Adherencia 30 d' },
];

export function ClientTable({ clients, overview, groupLabel, onOpen, sort, onSort }) {
  return (
    <div className="cv__table" role="table" aria-label="Clientes">
      <div className="cv__head" role="row">
        {COLUMNS.map(col => {
          const on = sort.key === col.key;
          return (
            <button
              key={col.key}
              type="button"
              role="columnheader"
              className={`cv__th ${on ? 'cv__th--on' : ''}`}
              aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
              onClick={() => onSort(col.key)}
            >
              {col.label}
              {on && (sort.dir === 'asc'
                ? <ChevronUp size={13} strokeWidth={2.5} aria-hidden="true" />
                : <ChevronDown size={13} strokeWidth={2.5} aria-hidden="true" />)}
            </button>
          );
        })}
      </div>
      {clients.map(c => {
        const info = overview?.[String(c.id)] || (overview ? {} : null);
        return (
          <button key={c.id} type="button" role="row" className="cv__row" onClick={() => onOpen(c.id)} aria-label={`Abrir la ficha de ${fullName(c)}`}>
            <span className="cv__bar" style={{ background: barColor(overview ? info : null) }} aria-hidden="true" />
            <span role="cell" className="cv__cell cv__cell--name">
              <ClientAvatar client={c} size={28} />
              <span className="cv__cell-text">{fullName(c)}</span>
              <ClientStateChip client={c} />
            </span>
            <span role="cell" className="cv__cell cv__cell--muted"><span className="cv__cell-text">{groupLabel(c) || '—'}</span></span>
            <span role="cell" className="cv__cell"><span className="cv__cell-text">{info?.program || '—'}</span></span>
            <span role="cell" className="cv__cell">
              <span className="cv__cell-text">{overview ? (info?.nextDate ? nextSessionLabel(info.nextDate) : <span className="cv__none">Nada programado</span>) : ''}</span>
            </span>
            <span role="cell" className="cv__cell">
              {info?.pct != null
                ? <span className="cv__cell-text">{info.pct} %<span className="cv__cell-aux"> · {info.done} de {info.total}</span></span>
                : <span className="cv__cell-text">—</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
