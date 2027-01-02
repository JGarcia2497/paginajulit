import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Users, X } from 'lucide-react';
import { storage } from '../../services/storage';
import { moveTeamSession, editTeamSession, deleteTeamSession } from '../../services/teamSync';
import { toast } from '../../utils/toast';
import { isTrackedClient } from '../../utils/clientState';
import { toDateKey } from '../../utils/dateUtils';
import { memberStatus } from '../../utils/teamEvents';
import { assignmentToEvent } from '../today/planning';
import { clientFullName, formatLongDay, formatShortDay } from '../today/todayUtils';
import SessionCopyEditor from './SessionCopyEditor';
import { personActionsFor, usePersonSession } from './usePersonSession';
import './TeamSession.css';
import { useBackClose } from '../../hooks/useBackClose';

const WIDTH = 340;
const MARGIN = 8;

/* Ventana de una sesión de equipo: sus jugadores con el estado de cada uno, y
   Mover, Editar sesión y Borrar. Los tres cambian solo lo pendiente de quien
   no tiene un cambio propio; lo hecho no se toca nunca. Pulsar a alguien abre
   debajo lo que se puede cambiar solo a esa persona. */
export default function TeamSessionWindow({ event, rect, startInMove = false, holidayOf, onClose, onChanged }) {
  const { teamAssignmentId: teamId, teamSessionId: sid } = event;
  const ref = useRef(null);
  const trigger = useRef(null);
  const [data, setData] = useState({ state: 'loading' });
  const [mode, setMode] = useState(startInMove ? 'move' : 'list'); // list | move
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(event.date);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null); // persona con sus acciones abiertas
  const [pos, setPos] = useState({ left: -9999, top: -9999 });
  const todayKey = toDateKey(new Date());

  const load = useCallback(async () => {
    try {
      const [team, copies, clients] = await Promise.all([storage.getTeamAssignment(teamId), storage.getTeamCopies(teamId, sid), storage.getClients()]);
      const byId = new Map(clients.filter(isTrackedClient).map(c => [String(c.id), c]));
      const out = new Set((team?.excluded?.[sid] || []).map(String));
      const rows = copies.filter(a => byId.has(String(a.clientId)))
        .map(a => ({ client: byId.get(String(a.clientId)), ev: assignmentToEvent(a, clientFullName(byId.get(String(a.clientId))), todayKey) }));
      copies.forEach(a => out.delete(String(a.clientId)));
      out.forEach(id => { if (byId.has(id)) rows.push({ client: byId.get(id), ev: null }); });
      rows.sort((a, b) => clientFullName(a.client).localeCompare(clientFullName(b.client), 'es'));
      setData({ state: 'ready', team, rows });
    } catch (err) {
      console.error(err);
      setData({ state: 'error', error: err.message });
    }
  }, [teamId, sid, todayKey]);
  useEffect(() => { load(); }, [load]);

  const person = usePersonSession({ onChanged: (info) => { setOpenId(null); load(); onChanged?.(info); } });
  const blocked = editing || person.busy;

  const session = data.team?.sessions?.[sid];
  const alive = data.team?.status === 'active' && session && !session.deleted;

  // Junto a la entrada pulsada, sin salirse de la pantalla.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(WIDTH, vw - MARGIN * 2);
    const h = el.offsetHeight;
    let left = rect ? rect.left : (vw - w) / 2;
    left = Math.max(MARGIN, Math.min(left, vw - w - MARGIN));
    let top = rect ? rect.bottom + 4 : Math.max(MARGIN, (vh - h) / 2);
    if (top + h > vh - MARGIN) top = Math.max(MARGIN, vh - h - MARGIN);
    setPos({ left, top, width: w });
  }, [rect, data, mode, blocked, openId]);

  useEffect(() => {
    if (blocked) return undefined;
    if (!ref.current?.contains(document.activeElement)) { trigger.current = trigger.current || document.activeElement; ref.current?.focus(); }
    const onKey = (e) => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); onClose(); trigger.current?.focus?.(); } };
    const onDown = (e) => { if (!busy && !ref.current?.contains(e.target)) onClose(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [onClose, busy, blocked]);
  useBackClose(() => { if (!busy) onClose(); });
  useEffect(() => { if (mode === 'move') ref.current?.querySelector('input')?.focus(); }, [mode, data.state]);

  const run = async (job, done, fail) => {
    setBusy(true);
    try {
      await job();
      toast.success(done);
      onChanged?.();
      onClose();
    } catch (err) {
      console.error(err);
      toast.error(`${fail}: ${err.message}`);
      setBusy(false);
    }
  };

  const move = (e) => {
    e.preventDefault();
    if (!date || date === session?.date) { setMode('list'); return; }
    run(() => moveTeamSession(teamId, sid, date), `${event.teamName}: sesión movida al ${formatShortDay(date)}`, 'No se pudo mover');
  };
  const remove = () => {
    const done = data.rows.filter(r => r.ev?.state === 'completed').length;
    const own = data.rows.filter(r => r.ev?.teamChanged && r.ev.state !== 'completed').length;
    const keep = [done ? `${done} ya hecha${done === 1 ? '' : 's'}` : '', own ? `${own} cambiada${own === 1 ? '' : 's'}` : ''].filter(Boolean).join(' y ');
    if (!window.confirm(`¿Borrar «${event.title}» del ${formatLongDay(event.date)} a ${event.teamName}?\nSe quita a quien la tiene pendiente${keep ? `; se conserva${done + own === 1 ? '' : 'n'} ${keep}` : ''}. No se puede deshacer.`)) return;
    run(() => deleteTeamSession(teamId, sid), `Sesión de ${event.teamName} borrada`, 'No se pudo borrar');
  };

  const holiday = mode === 'move' && date ? holidayOf?.(date) : null;
  const count = data.rows?.length || 0;

  if (editing) {
    return (
      <SessionCopyEditor title={`Editar sesión · ${event.teamName}`} session={data.team.snaps[session.snap]}
        onClose={() => setEditing(false)}
        onSave={async (form) => {
          await editTeamSession(teamId, sid, form);
          toast.success(`Sesión de ${event.teamName} cambiada`);
          onChanged?.();
          onClose();
        }} />
    );
  }

  // Mientras hay otra ventana encima, esta espera cerrada.
  if (person.busy) return person.layer;

  return createPortal(
    <div ref={ref} className="tsw" role="dialog" aria-label={`${event.teamName}: ${event.title}`} style={pos} tabIndex={-1}>
      <div className="tsw__head">
        <div className="tsw__who">
          <h2 className="tsw__title"><Users size={15} strokeWidth={2} aria-hidden="true" /> {event.teamName} · {event.title}</h2>
          <p className="tsw__sub">{formatLongDay(event.date)}{count > 0 && ` · ${count} ${count === 1 ? 'persona' : 'personas'}`}</p>
        </div>
        <button type="button" className="smenu__close" onClick={onClose} aria-label="Cerrar"><X size={16} strokeWidth={2} aria-hidden="true" /></button>
      </div>

      {data.state === 'loading' && <p className="tsw__state" role="status">Cargando…</p>}
      {data.state === 'error' && <p className="tsw__state tsw__state--error" role="alert">No se pudo cargar. {data.error}</p>}
      {data.state === 'ready' && mode === 'list' && (
        <>
          <ul className="tsw__list" aria-label="Personas del equipo">
            {data.rows.map(({ client, ev }) => {
              const st = memberStatus(ev, formatShortDay);
              const id = String(client.id);
              const actions = alive ? personActionsFor(ev || { teamAssignmentId: teamId, teamSessionId: sid, clientId: id, clientName: clientFullName(client) }, person, { canRestore: !!ev || session.date >= todayKey }) : [];
              const open = openId === id;
              const line = (
                <>
                  <span className="tsw__name">{clientFullName(client)}</span>
                  <span className={`tsw__st tsw__st--${st.key}`} title={st.label}>{st.label}</span>
                </>
              );
              return (
                <li key={id} className="tsw__item">
                  {actions.length === 0 ? <div className="tsw__row">{line}</div> : (
                    <button type="button" className="tsw__row tsw__row--btn" aria-expanded={open} onClick={() => setOpenId(open ? null : id)}>
                      {line}<ChevronDown size={14} strokeWidth={2} className="tsw__chev" aria-hidden="true" />
                    </button>
                  )}
                  {open && (
                    <div className="tsw__person" role="group" aria-label={`Cambiar solo a ${clientFullName(client)}`}>
                      {actions.map(a => <button key={a.key} type="button" className={`tsw__link ${a.danger ? 'tsw__link--danger' : ''}`} onClick={a.run}>{a.label}</button>)}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {alive && (
            <div className="tsw__actions">
              <button type="button" className="tsw__btn" onClick={() => setMode('move')} disabled={busy}>Mover</button>
              <button type="button" className="tsw__btn" onClick={() => setEditing(true)} disabled={busy}>Editar sesión</button>
              <button type="button" className="tsw__btn tsw__btn--danger" onClick={remove} disabled={busy}>{busy ? 'Borrando…' : 'Borrar'}</button>
            </div>
          )}
        </>
      )}
      {data.state === 'ready' && mode === 'move' && alive && (
        <form className="smenu__form tsw__move" onSubmit={move}>
          <label className="smenu__label" htmlFor="tsw-date">Nueva fecha</label>
          <input id="tsw-date" type="date" className="el__input smenu__date" value={date} onChange={e => setDate(e.target.value)} required />
          {holiday && <p className="smenu__warn" role="status">Festivo: {holiday.name}{holiday.tentative ? ' (pendiente de confirmar)' : ''}.</p>}
          <div className="smenu__actions">
            <button type="button" className="el__btn el__btn--ghost" onClick={() => setMode('list')} disabled={busy}>Volver</button>
            <button type="submit" className="el__btn el__btn--primary" disabled={busy || !date}>{busy ? 'Moviendo…' : 'Mover'}</button>
          </div>
        </form>
      )}
    </div>,
    document.body,
  );
}
