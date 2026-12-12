import { useEffect, useState } from 'react';
import { subscribeToasts, dismissToast } from '../utils/toast';
import './Toaster.css';

const ICON = { success: '✓', error: '!', info: 'i' };

/**
 * Pinta los avisos de utils/toast.js. Dos regiones aria-live, siempre en el
 * DOM (si se crean a la vez que el aviso, algunos lectores no lo leen):
 * "polite" para confirmaciones y "assertive" para errores.
 */
export default function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => subscribeToasts(setItems), []);

  const render = (list) => list.map(t => (
    <div key={t.id} className={`toast toast--${t.type}`}>
      <span className="toast__icon" aria-hidden="true">{ICON[t.type]}</span>
      <span className="toast__msg">{t.message}</span>
      {t.action && (
        <button
          type="button"
          className="toast__action"
          onClick={() => { dismissToast(t.id); t.action.onClick(); }}
        >
          {t.action.label}
        </button>
      )}
      <button type="button" className="toast__close" onClick={() => dismissToast(t.id)} aria-label="Cerrar aviso">×</button>
    </div>
  ));

  return (
    <div className="toaster">
      <div aria-live="polite" role="status" className="toaster__region">
        {render(items.filter(t => t.type !== 'error'))}
      </div>
      <div aria-live="assertive" role="alert" className="toaster__region">
        {render(items.filter(t => t.type === 'error'))}
      </div>
    </div>
  );
}
