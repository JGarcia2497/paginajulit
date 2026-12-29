import { useEffect, useRef, useState } from 'react';
import { createFocusTrap } from '../../utils/focusTrap';
import { overlayCloseProps } from '../../utils/overlayClose';
import { storage } from '../../services/storage';
import { formatLongDay } from '../today/todayUtils';
import './SessionMenu.css';

/* Confirmar el borrado de una sesión. Al abrirse comprueba si el deportista
   ya ha apuntado datos (busca un resultado ligado, no se fía del estado): en
   ese caso no se borra y se ofrece cancelarla. */
export default function DeleteSessionDialog({ event, onClose, onConfirm, onCancelInstead }) {
  const [phase, setPhase] = useState('checking'); // checking | ready | busy | has-results | error
  const ref = useRef(null);
  const busy = phase === 'busy';
  const cancelled = event.status === 'cancelled';

  useEffect(() => {
    let alive = true;
    storage.hasResultForAssignment(event.assignmentId)
      .then(has => { if (alive) setPhase(has ? 'has-results' : 'ready'); })
      .catch(err => { console.error(err); if (alive) setPhase('error'); });
    return () => { alive = false; };
  }, [event.assignmentId]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  useEffect(() => {
    if (!ref.current) return undefined;
    return createFocusTrap(ref.current, document.activeElement);
  }, []);

  const confirm = async () => {
    setPhase('busy');
    try {
      await onConfirm(event);
      onClose();
    } catch (err) {
      setPhase(err.code === 'has-results' ? 'has-results' : 'ready');
    }
  };

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="sdelete-title" {...overlayCloseProps(() => !busy && onClose())}>
      <div className="el__modal scancel" ref={ref}>
        <div className="el__modal-header">
          <h2 id="sdelete-title" className="el__modal-title">Borrar sesión</h2>
        </div>
        <div className="scancel__body">
          <p>
            <span className="scancel__who">{event.clientName}</span> · {event.title} · {formatLongDay(event.date)}
          </p>
          <p role="status">
            {phase === 'has-results'
              ? `No se puede borrar: el deportista ya ha apuntado datos en esta sesión.${cancelled ? ' Ya está cancelada, así que no cuenta.' : ' Puedes cancelarla; los datos se conservan.'}`
              : phase === 'error'
                ? 'No se ha podido comprobar si tiene datos apuntados. Revisa la conexión e inténtalo de nuevo.'
                : 'No se puede deshacer. El deportista dejará de verla en su portal.'}
          </p>
        </div>
        <div className="scancel__actions">
          <button type="button" className="el__btn el__btn--ghost" onClick={onClose} disabled={busy}>Volver</button>
          {phase === 'has-results' ? !cancelled && (
            <button type="button" className="el__btn el__btn--primary" onClick={() => onCancelInstead(event)}>Cancelar sesión</button>
          ) : phase !== 'error' && (
            <button type="button" className="el__btn el__btn--primary scancel__danger" onClick={confirm} disabled={phase !== 'ready'}>
              {busy ? 'Borrando…' : phase === 'checking' ? 'Comprobando…' : 'Borrar'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
