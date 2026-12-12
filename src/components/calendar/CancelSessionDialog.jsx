import { useEffect, useRef, useState } from 'react';
import { createFocusTrap } from '../../utils/focusTrap';
import { overlayCloseProps } from '../../utils/overlayClose';
import { formatLongDay } from '../today/todayUtils';
import './SessionMenu.css';

/* Confirmar la cancelación de una sesión, con motivo opcional. La sesión no
   se borra: queda "Cancelada" y se puede reactivar. */
export default function CancelSessionDialog({ event, onClose, onConfirm }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  useEffect(() => {
    if (!ref.current) return undefined;
    return createFocusTrap(ref.current, document.activeElement);
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onConfirm(event, reason.trim());
      onClose();
    } catch {
      setBusy(false);
    }
  };

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="scancel-title" {...overlayCloseProps(() => !busy && onClose())}>
      <form className="el__modal scancel" ref={ref} onSubmit={submit} onClick={e => e.stopPropagation()}>
        <div className="el__modal-header">
          <h2 id="scancel-title" className="el__modal-title">Cancelar sesión</h2>
        </div>
        <div className="scancel__body">
          <p>
            <span className="scancel__who">{event.clientName}</span> · {event.title} · {formatLongDay(event.date)}
          </p>
          <p>No se borra: quedará como cancelada (también en el portal del deportista) y podrás reactivarla.</p>
          <label className="el__label" htmlFor="scancel-reason">Motivo (opcional)</label>
          <textarea
            id="scancel-reason"
            className="el__input el__input--textarea"
            rows="2"
            maxLength={300}
            value={reason}
            onChange={e => setReason(e.target.value)}
            placeholder="Ej.: lesión, partido, viaje…"
            autoFocus
          />
        </div>
        <div className="scancel__actions">
          <button type="button" className="el__btn el__btn--ghost" onClick={onClose} disabled={busy}>Volver</button>
          <button type="submit" className="el__btn el__btn--primary scancel__danger" disabled={busy}>
            {busy ? 'Cancelando…' : 'Cancelar sesión'}
          </button>
        </div>
      </form>
    </div>
  );
}
