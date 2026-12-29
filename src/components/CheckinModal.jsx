import { useState } from 'react';
import { overlayCloseProps } from '../utils/overlayClose';
import { missingRequired, buildCheckinPayload, MAX_TEXT } from '../utils/checkins';
import './Checkin.css';

/* Check-in semanal del deportista (portal), según la plantilla de Ajustes.
   Se envía todo junto (`onSubmit({ answers, weight })`). */
function Choice({ options, value, onChange, labelId }) {
  return (
    <div className="cp__rating-picker" role="group" aria-labelledby={labelId}>
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          className={`cp__rating-btn ci__choice ${value === o.value ? 'cp__rating-btn--active' : ''}`}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
        >{o.label}</button>
      ))}
    </div>
  );
}

const SCALE = [1, 2, 3, 4, 5].map(n => ({ value: n, label: String(n) }));

function Question({ q, value, onChange }) {
  const id = `ci-${q.id}`;
  return (
    <div className="ci__scale">
      <div className="ci__scale-head">
        <span id={id} className="ci__scale-label">{q.label}{!q.required && <span className="ci__opt"> (opcional)</span>}</span>
      </div>
      {q.type === 'scale' && <Choice labelId={id} options={SCALE} value={value} onChange={onChange} />}
      {q.type === 'choice' && <Choice labelId={id} options={(q.options || []).map(o => ({ value: o, label: o }))} value={value} onChange={onChange} />}
      {q.type === 'yesno' && (
        <>
          <Choice
            labelId={id}
            options={[{ value: 'si', label: 'Sí' }, { value: 'no', label: 'No' }]}
            value={value?.answer === true ? 'si' : value?.answer === false ? 'no' : undefined}
            onChange={(v) => onChange({ ...(value || {}), answer: v === 'si' })}
          />
          {value?.answer === true && q.followUp && (
            <input
              type="text"
              className="el__input ci__input"
              maxLength={MAX_TEXT}
              placeholder={q.followUp}
              aria-label={q.followUp}
              value={value.detail || ''}
              onChange={e => onChange({ ...value, detail: e.target.value })}
            />
          )}
        </>
      )}
      {q.type === 'number' && (
        <div className="ci__number">
          <input
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            className="el__input ci__input"
            aria-labelledby={id}
            value={value ?? ''}
            onChange={e => onChange(e.target.value)}
          />
          {q.unit && <span className="ci__unit">{q.unit}</span>}
        </div>
      )}
      {q.type === 'text' && (
        <input type="text" className="el__input ci__input" maxLength={MAX_TEXT} aria-labelledby={id} value={value || ''} onChange={e => onChange(e.target.value)} />
      )}
    </div>
  );
}

export default function CheckinModal({ template, onClose, onSubmit }) {
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const blocked = missingRequired(template.questions, values);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await onSubmit(buildCheckinPayload(template, values));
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
          {template.questions.map(q => (
            <Question key={q.id} q={q} value={values[q.id]} onChange={v => setValues(prev => ({ ...prev, [q.id]: v }))} />
          ))}
        </div>

        <div className="cp__logger-footer">
          <div className="ci__foot">
            <button type="button" className="el__btn el__btn--ghost" onClick={onClose}>Más tarde</button>
            <button type="button" className="el__btn el__btn--primary" onClick={send} disabled={blocked || busy}>
              {busy ? 'Enviando…' : 'Enviar check-in'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
