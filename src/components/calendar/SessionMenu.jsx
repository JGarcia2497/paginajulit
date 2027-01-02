import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, CircleSlash, ExternalLink, Dumbbell, Replace, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import { SESSION_STATES, isReschedulable } from '../../utils/sessionStatus';
import { formatShortDay } from '../today/todayUtils';
import './SessionMenu.css';
import { useBackClose } from '../../hooks/useBackClose';

const WIDTH = 260;
const MARGIN = 8;
const PERSON_ICONS = { swap: Replace, edit: Dumbbell, restore: Undo2 };

/* Menú pequeño de una sesión, junto al chip pulsado:
   Abrir · Reprogramar (elige fecha aquí mismo) · Cancelar sesión, o
   Cambiar por otra sesión y Editar sus ejercicios (`personActions`) ·
   Reactivar si ya está cancelada · Borrar sesión (menos las completadas).
   Se cierra con Escape o al pulsar fuera.
   - holidayOf(dateKey): festivo de ese día (o null), para avisar sin
     bloquear al reprogramar. */
export default function SessionMenu({
  event, anchorRect, onClose, onOpen, onReschedule, onCancel, onReactivate, onDelete, holidayOf,
  startInReschedule = false, personActions = [],
}) {
  const ref = useRef(null);
  const [mode, setMode] = useState(startInReschedule ? 'reschedule' : 'menu');
  const [date, setDate] = useState(event.date);
  const [busy, setBusy] = useState(false);
  const [pos, setPos] = useState({ left: -9999, top: -9999 });

  const isWorkout = event.type === 'workout' && event.assignmentId;
  const cancelled = event.status === 'cancelled';
  const canReschedule = isWorkout && isReschedulable(event.status);
  const canCancel = isWorkout && !cancelled && event.status !== 'completed';
  const canDelete = isWorkout && !['completed', 'skipped'].includes(event.status);
  const state = SESSION_STATES[event.state] || null;
  const holiday = mode === 'reschedule' && date && holidayOf ? holidayOf(date) : null;

  // Colocar junto al chip sin salirse de la pantalla (o centrado si no hay chip).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const h = el.offsetHeight;
    const w = Math.min(WIDTH, vw - MARGIN * 2);
    if (!anchorRect) {
      setPos({ left: (vw - w) / 2, top: Math.max(MARGIN, (vh - h) / 2), width: w });
      return;
    }
    let left = anchorRect.left;
    if (left + w > vw - MARGIN) left = vw - w - MARGIN;
    left = Math.max(MARGIN, left);
    let top = anchorRect.bottom + 4;
    if (top + h > vh - MARGIN) top = Math.max(MARGIN, anchorRect.top - h - 4);
    setPos({ left, top, width: w });
  }, [anchorRect, mode]);

  // Foco al abrir y al cambiar de modo; Escape y clic fuera cierran.
  useEffect(() => {
    const first = ref.current?.querySelector(mode === 'reschedule' ? 'input' : '[role="menuitem"]');
    first?.focus();
  }, [mode]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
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

  // Flechas arriba/abajo entre las opciones del menú.
  const onMenuKey = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...ref.current.querySelectorAll('[role="menuitem"]')];
    const i = items.indexOf(document.activeElement);
    e.preventDefault();
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };

  const saveDate = async (e) => {
    e.preventDefault();
    if (!date || date === event.date) { onClose(); return; }
    setBusy(true);
    try {
      await onReschedule(event, date);
      onClose();
    } catch {
      setBusy(false);
    }
  };

  useBackClose(onClose);
  return createPortal(
    <div
      ref={ref}
      className="smenu"
      style={{ left: pos.left, top: pos.top, width: pos.width }}
      role="dialog"
      aria-label={`Sesión de ${event.clientName}: ${event.title}`}
    >
      <div className="smenu__head">
        <div className="smenu__who">
          <span className="smenu__client">{event.clientName}</span>
          <span className="smenu__title">{event.title}</span>
          <span className="smenu__meta">
            {state && <span className="smenu__dot" style={{ background: state.color }} aria-hidden="true" />}
            {state ? state.label : ''} · {formatShortDay(event.date)}{event.teamAssignmentId ? (event.teamChanged ? ' · Cambiada' : ' · De su equipo') : ''}
          </span>
          {cancelled && event.cancelReason && <span className="smenu__reason">Motivo: {event.cancelReason}</span>}
        </div>
        <button type="button" className="smenu__close" onClick={onClose} aria-label="Cerrar menú">
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      {mode === 'menu' ? (
        <div className="smenu__items" role="menu" aria-label="Acciones de la sesión" onKeyDown={onMenuKey}>
          <button type="button" role="menuitem" className="smenu__item" onClick={() => { onClose(); onOpen(event); }}>
            <ExternalLink size={16} strokeWidth={2} aria-hidden="true" /> Abrir
          </button>
          {canReschedule && (
            <button type="button" role="menuitem" className="smenu__item" onClick={() => setMode('reschedule')}>
              <CalendarClock size={16} strokeWidth={2} aria-hidden="true" /> Reprogramar
            </button>
          )}
          {personActions.filter(x => x.key !== 'remove').map(({ key, label, run }) => {
            const Icon = PERSON_ICONS[key];
            return (
              <button key={key} type="button" role="menuitem" className="smenu__item" onClick={() => { onClose(); run(); }}>
                <Icon size={16} strokeWidth={2} aria-hidden="true" /> {label}
              </button>
            );
          })}
          {canCancel && (
            <button type="button" role="menuitem" className="smenu__item smenu__item--danger" onClick={() => { onClose(); onCancel(event); }}>
              <CircleSlash size={16} strokeWidth={2} aria-hidden="true" /> Cancelar sesión
            </button>
          )}
          {isWorkout && cancelled && (
            <button type="button" role="menuitem" className="smenu__item" onClick={() => { onClose(); onReactivate(event); }}>
              <RotateCcw size={16} strokeWidth={2} aria-hidden="true" /> Reactivar
            </button>
          )}
          {canDelete && (
            <>
              <div className="smenu__sep" role="separator" />
              <button type="button" role="menuitem" className="smenu__item smenu__item--danger" onClick={() => { onClose(); onDelete(event); }}>
                <Trash2 size={16} strokeWidth={2} aria-hidden="true" /> {event.teamAssignmentId ? 'Quitársela' : 'Borrar sesión'}
              </button>
            </>
          )}
        </div>
      ) : (
        <form className="smenu__form" onSubmit={saveDate}>
          <label className="smenu__label" htmlFor="smenu-date">Nueva fecha</label>
          <input
            id="smenu-date"
            type="date"
            className="el__input smenu__date"
            value={date}
            onChange={e => setDate(e.target.value)}
            required
          />
          {holiday && (
            <p className="smenu__warn" role="status">Festivo: {holiday.name}{holiday.tentative ? ' (pendiente de confirmar)' : ''}.</p>
          )}
          <div className="smenu__actions">
            <button type="button" className="el__btn el__btn--ghost" onClick={() => (startInReschedule ? onClose() : setMode('menu'))} disabled={busy}>Volver</button>
            <button type="submit" className="el__btn el__btn--primary" disabled={busy || !date}>{busy ? 'Guardando…' : 'Guardar'}</button>
          </div>
        </form>
      )}
    </div>,
    document.body
  );
}
