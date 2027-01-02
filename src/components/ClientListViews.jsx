import { useEffect, useRef, useState } from 'react';
import { ChevronUp, ChevronDown, MoreVertical, ExternalLink, Pencil, MessageCircle, Mail, PauseCircle, PlayCircle, Trash2 } from 'lucide-react';
import { useMessageTemplates } from '../hooks/useMessageTemplates';
import { fillTemplate, whatsappUrl, mailtoUrl } from '../utils/messages';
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

/* La barrita lateral indica el estado del cliente (no si tiene sesiones). */
function barColor(c) {
  return `var(--state-${{ active: 'active', paused: 'paused', left: 'left' }[clientStateOf(c)]})`;
}

export function ClientAvatar({ client, size = 32, dim = false }) {
  return client.image ? (
    <img src={client.image} alt="" className={`cv__avatar ${dim ? 'cv__avatar--dim' : ''}`} style={{ width: size, height: size }} />
  ) : (
    <span className={`cv__avatar cv__avatar--initials ${dim ? 'cv__avatar--dim' : ''}`} style={{ width: size, height: size, fontSize: size <= 32 ? 12 : 14 }} aria-hidden="true">
      {initialsOf(client)}
    </span>
  );
}

/* Menú de los tres puntos de cada tarjeta: accesos rápidos sin abrir la ficha. */
function CardMenu({ client, onOpen, onEdit, onDelete, onChangeState }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const templates = useMessageTemplates();
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const text = fillTemplate(templates.free, { nombre: client.firstName || '', sesion: '', dia: '' });
  const wa = whatsappUrl(client.phone, text);
  const mail = mailtoUrl(client.email, text, '');
  const active = clientStateOf(client) === 'active';
  const run = (fn) => () => { setOpen(false); fn(); };
  const name = fullName(client);

  return (
    <div className="cv__menu" ref={ref}>
      <button type="button" className="cv__more" aria-label={`Más acciones de ${name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <MoreVertical size={16} strokeWidth={2} aria-hidden="true" />
      </button>
      {open && (
        <div className="cv__pop" role="menu">
          <button type="button" role="menuitem" className="cv__pop-item" onClick={run(() => onOpen(client.id))}><ExternalLink size={14} aria-hidden="true" />Abrir ficha</button>
          <button type="button" role="menuitem" className="cv__pop-item" onClick={run(() => onEdit(client))}><Pencil size={14} aria-hidden="true" />Editar perfil</button>
          {wa
            ? <a role="menuitem" className="cv__pop-item" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}><MessageCircle size={14} aria-hidden="true" />WhatsApp</a>
            : <button type="button" role="menuitem" className="cv__pop-item" disabled title="Falta el teléfono"><MessageCircle size={14} aria-hidden="true" />WhatsApp (sin teléfono)</button>}
          {mail
            ? <a role="menuitem" className="cv__pop-item" href={mail} onClick={() => setOpen(false)}><Mail size={14} aria-hidden="true" />Email</a>
            : <button type="button" role="menuitem" className="cv__pop-item" disabled title="Falta el correo"><Mail size={14} aria-hidden="true" />Email · sin correo</button>}
          {active
            ? <button type="button" role="menuitem" className="cv__pop-item" onClick={run(() => onChangeState(client, 'paused'))}><PauseCircle size={14} aria-hidden="true" />Pasar a En pausa</button>
            : <button type="button" role="menuitem" className="cv__pop-item" onClick={run(() => onChangeState(client, 'active'))}><PlayCircle size={14} aria-hidden="true" />Reactivar</button>}
          <button type="button" role="menuitem" className="cv__pop-item cv__pop-item--danger" onClick={run(() => onDelete(client))}><Trash2 size={14} aria-hidden="true" />Eliminar</button>
        </div>
      )}
    </div>
  );
}

export function ClientCards({ clients, overview, groupNames, onOpen, onEdit, onDelete, onChangeState }) {
  return (
    <ul className="cv__cards" aria-label="Clientes">
      {clients.map(c => {
        const info = overview?.[String(c.id)] || (overview ? {} : null);
        const next = overview ? (info?.nextDate ? nextSessionLabel(info.nextDate) : 'Sin sesión') : '';
        const names = groupNames(c);
        const chip = names.length ? `${names[0]}${names.length > 1 ? ` +${names.length - 1}` : ''}` : '';
        return (
          <li key={c.id}>
            <button type="button" className={`cv__card cv__card--${clientStateOf(c)}`} onClick={() => onOpen(c.id)} aria-label={`Abrir la ficha de ${fullName(c)}`}>
              <span className="cv__bar" style={{ background: barColor(c) }} aria-hidden="true" />
              <ClientAvatar client={c} size={46} dim={clientStateOf(c) !== 'active'} />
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
            <CardMenu client={c} onOpen={onOpen} onEdit={onEdit} onDelete={onDelete} onChangeState={onChangeState} />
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
    <div className="cv__table" data-scroll="clientes" role="table" aria-label="Clientes">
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
          <button key={c.id} type="button" role="row" className={`cv__row cv__row--${clientStateOf(c)}`} onClick={() => onOpen(c.id)} aria-label={`Abrir la ficha de ${fullName(c)}`}>
            <span className="cv__bar" style={{ background: barColor(c) }} aria-hidden="true" />
            <span role="cell" className="cv__cell cv__cell--name">
              <ClientAvatar client={c} size={28} dim={clientStateOf(c) !== 'active'} />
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
