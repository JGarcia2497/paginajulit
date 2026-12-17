import { useEffect, useRef, useState } from 'react';
import { storage } from '../services/storage';
import { createFocusTrap } from '../utils/focusTrap';
import { overlayCloseProps } from '../utils/overlayClose';
import { toDateKey } from '../utils/dateUtils';
import { isReschedulable } from '../utils/sessionStatus';
import { CLIENT_STATES } from '../utils/clientState';
import './calendar/SessionMenu.css';

/* Confirmar pasar un cliente a En pausa o Baja. Si tiene sesiones por
   delante, lo dice y deja elegir entre dejarlas o cancelarlas (con el flujo
   de cancelar de la fase 7: quedan "Canceladas", no se borran). */
export default function ClientStateDialog({ client, state, onClose, onConfirm }) {
  const [upcoming, setUpcoming] = useState(null);
  const [cancel, setCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const label = CLIENT_STATES.find(s => s.value === state)?.label || '';
  const name = `${client.firstName || ''} ${client.lastName || ''}`.trim();

  useEffect(() => {
    let alive = true;
    const today = toDateKey(new Date());
    const end = new Date(); end.setFullYear(end.getFullYear() + 2);
    storage.getWorkoutAssignmentsInRange(today, toDateKey(end))
      .then(list => { if (alive) setUpcoming(list.filter(a => String(a.clientId) === String(client.id) && isReschedulable(a.status))); })
      .catch(() => { if (alive) setUpcoming([]); });
    return () => { alive = false; };
  }, [client.id]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);
  useEffect(() => (ref.current ? createFocusTrap(ref.current, document.activeElement) : undefined), []);

  const n = upcoming?.length || 0;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onConfirm({ cancelIds: cancel ? upcoming.map(a => a.id) : [], reason: `Cliente ${state === 'paused' ? 'en pausa' : 'de baja'}` });
      onClose();
    } catch {
      setBusy(false);
    }
  };

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="cstate-title" {...overlayCloseProps(() => !busy && onClose())}>
      <form className="el__modal scancel" ref={ref} onSubmit={submit} onClick={e => e.stopPropagation()}>
        <div className="el__modal-header">
          <h2 id="cstate-title" className="el__modal-title">Pasar a {label}</h2>
        </div>
        <div className="scancel__body">
          <p><span className="scancel__who">{name}</span> pasará a <strong>{label}</strong>. Dejará de salir en Hoy y en la Agenda; su acceso al portal no cambia y no se borra ningún dato.</p>
          {upcoming === null && <p role="status">Comprobando sus sesiones…</p>}
          {n > 0 && (
            <fieldset className="cstate__choice">
              <legend><strong>Tiene {n} {n === 1 ? 'sesión' : 'sesiones'} por delante.</strong></legend>
              <label className="cstate__opt"><input type="radio" name="cstate-sessions" checked={!cancel} onChange={() => setCancel(false)} /> Dejarlas como están</label>
              <label className="cstate__opt"><input type="radio" name="cstate-sessions" checked={cancel} onChange={() => setCancel(true)} /> Cancelarlas (quedan como canceladas y se pueden reactivar)</label>
            </fieldset>
          )}
        </div>
        <div className="scancel__actions">
          <button type="button" className="el__btn el__btn--ghost" onClick={onClose} disabled={busy}>Volver</button>
          <button type="submit" className="el__btn el__btn--primary" disabled={busy || upcoming === null}>
            {busy ? 'Guardando…' : `Pasar a ${label}`}
          </button>
        </div>
      </form>
    </div>
  );
}
