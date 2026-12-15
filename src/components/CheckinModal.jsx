import { useState } from 'react';
import { overlayCloseProps } from '../utils/overlayClose';
import { WELLNESS_ITEMS } from '../utils/wellness';
import './Checkin.css';

/* Check-in semanal del deportista (portal). Primera pantalla: las cinco
   escalas de bienestar (1-5), una por toque. Se guarda todo en un solo
   documento al enviar (`onSubmit({ wellness })`). */
export default function CheckinModal({ onClose, onSubmit }) {
  const [wellness, setWellness] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const complete = WELLNESS_ITEMS.every(i => wellness[i.key]);

  const send = async () => {
    if (!complete) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit({ wellness });
    } catch (err) {
      setError(err.message || 'No se pudo enviar el check-in.');
      setBusy(false);
    }
  };

  return (
    <div className="cp__logger-overlay" role="dialog" aria-modal="true" aria-labelledby="ci-title" {...overlayCloseProps(() => onClose())}>
      <div className="cp__logger-modal ci" onClick={e => e.stopPropagation()}>
        <div className="cp__logger-header">
          <h3 id="ci-title">Check-in semanal</h3>
          <button type="button" className="cp__logger-close-btn" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>

        <div className="cp__logger-body">
          {error && <div className="el__error-msg" role="alert">{error}</div>}
          <p className="ci__intro">¿Cómo te has sentido esta semana? Toca un número en cada fila.</p>
          {WELLNESS_ITEMS.map(item => (
            <div key={item.key} className="ci__scale" role="group" aria-labelledby={`ci-${item.key}`}>
              <div className="ci__scale-head">
                <span id={`ci-${item.key}`} className="ci__scale-label">{item.label}</span>
                <span className="ci__scale-ends">1 {item.low} · 5 {item.high}</span>
              </div>
              <div className="cp__rating-picker">
                {[1, 2, 3, 4, 5].map(n => (
                  <button
                    key={n}
                    type="button"
                    className={`cp__rating-btn ${wellness[item.key] === n ? 'cp__rating-btn--active' : ''}`}
                    aria-pressed={wellness[item.key] === n}
                    onClick={() => setWellness(w => ({ ...w, [item.key]: n }))}
                  >{n}</button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="cp__logger-footer">
          <div className="ci__foot">
            <button type="button" className="el__btn el__btn--ghost" onClick={onClose}>Más tarde</button>
            <button type="button" className="el__btn el__btn--primary" onClick={send} disabled={!complete || busy}>
              {busy ? 'Enviando…' : 'Enviar check-in'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
