import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, TriangleAlert, CalendarX, ChartColumn, Eye, Send } from 'lucide-react';
import ResultSummary from '../ResultSummary';
import { discomfortSummary } from '../../utils/workoutResult';
import { relativeDay } from './todayUtils';

/* Tarjetas de la derecha de la pantalla Hoy. Cada una con sus estados de
   carga, vacío y error. */

export function ClientLink({ id, name }) {
  if (!id) return <span>{name}</span>;
  return (
    <Link className="today__client-link" to={`/coach/clients?cliente=${encodeURIComponent(id)}`}>
      {name}
    </Link>
  );
}

function Card({ icon: Icon, title, count, subtitle, tone = 'default', children, id }) {
  return (
    <section className={`today__card today__card--${tone}`} aria-labelledby={id}>
      <header className="today__card-head">
        <h2 id={id} className="today__card-title">
          <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
          {title}
          {typeof count === 'number' && <span className="today__count">{count}</span>}
        </h2>
        {subtitle && <p className="today__card-sub">{subtitle}</p>}
      </header>
      {children}
    </section>
  );
}

function BlockState({ state, error, onRetry, empty, children }) {
  if (state === 'loading') return <p className="today__state" role="status">Cargando…</p>;
  if (state === 'error') {
    return (
      <div className="today__state today__state--error" role="alert">
        <p>No se pudo cargar. {error}</p>
        {onRetry && <button type="button" className="el__btn el__btn--ghost" onClick={onRetry}>Reintentar</button>}
      </div>
    );
  }
  if (empty) return <p className="today__state">{empty}</p>;
  return children;
}

/* 1. Por revisar ─────────────────────────────────────────── */
function ReviewItem({ item, todayKey, onReply, onMarkSeen }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const fieldId = `reply-${item.result.id}`;

  const run = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="today__item">
      <div className="today__item-head">
        <ClientLink id={item.clientId} name={item.clientName} />
        <span className="today__item-date">{relativeDay(item.dayKey, todayKey)}</span>
      </div>
      <p className="today__item-title">{item.title}</p>
      <ResultSummary result={item.result} showReview={false} compact />

      {open ? (
        <form
          className="today__reply"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            run(() => onReply(item, text.trim()));
          }}
        >
          <label className="sr-only" htmlFor={fieldId}>Feedback para {item.clientName}</label>
          <textarea
            id={fieldId}
            className="el__input el__input--textarea"
            rows="3"
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={`Escribe tu feedback para ${item.clientName}…`}
            autoFocus
          />
          <div className="today__actions">
            <button type="button" className="el__btn el__btn--ghost" onClick={() => setOpen(false)} disabled={busy}>Cancelar</button>
            <button type="submit" className="el__btn el__btn--primary" disabled={busy || !text.trim()}>
              <Send size={15} strokeWidth={1.75} aria-hidden="true" />
              {busy ? 'Enviando…' : 'Enviar'}
            </button>
          </div>
        </form>
      ) : (
        <div className="today__actions">
          <button type="button" className="el__btn el__btn--ghost" onClick={() => run(() => onMarkSeen(item))} disabled={busy}>
            <Eye size={15} strokeWidth={1.75} aria-hidden="true" />
            Marcar como vista
          </button>
          <button type="button" className="el__btn el__btn--primary" onClick={() => setOpen(true)} disabled={busy} aria-expanded={false}>
            <MessageSquare size={15} strokeWidth={1.75} aria-hidden="true" />
            Responder
          </button>
        </div>
      )}
    </li>
  );
}

export function ReviewCard({ state, error, items, todayKey, onReply, onMarkSeen, onRetry }) {
  return (
    <Card id="today-review" icon={MessageSquare} title="Por revisar" count={state === 'ready' ? items.length : undefined}
      subtitle="Sesiones completadas (últimos 30 días) sin feedback ni marca de vista." tone="accent">
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Todo revisado. No hay sesiones pendientes de mirar.' : null}>
        <ul className="today__list">
          {items.map(item => (
            <ReviewItem key={item.result.id} item={item} todayKey={todayKey} onReply={onReply} onMarkSeen={onMarkSeen} />
          ))}
        </ul>
      </BlockState>
    </Card>
  );
}

/* 2. Molestias ───────────────────────────────────────────── */
export function DiscomfortCard({ state, error, items, todayKey, onRetry }) {
  return (
    <Card id="today-discomfort" icon={TriangleAlert} title="Molestias" count={state === 'ready' ? items.length : undefined}
      subtitle="Últimos 7 días." tone="warning">
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Nadie ha marcado molestias esta semana.' : null}>
        <ul className="today__list">
          {items.map(item => (
            <li key={item.result.id} className="today__row">
              <div className="today__row-main">
                <ClientLink id={item.clientId} name={item.clientName} />
                <span className="today__row-detail">{discomfortSummary(item.result)}</span>
              </div>
              <span className={`today__intensity ${item.result.discomfortIntensity >= 7 ? 'today__intensity--high' : ''}`}
                aria-label={`Intensidad ${item.result.discomfortIntensity} de 10`}>
                {item.result.discomfortIntensity}/10
              </span>
              <span className="today__item-date">{relativeDay(item.dayKey, todayKey)}</span>
            </li>
          ))}
        </ul>
      </BlockState>
    </Card>
  );
}

/* 3. Sesiones perdidas ───────────────────────────────────── */
export function MissedCard({ state, error, items, todayKey, onRetry }) {
  return (
    <Card id="today-missed" icon={CalendarX} title="Sesiones perdidas" count={state === 'ready' ? items.length : undefined}
      subtitle="Últimos 7 días." tone="orange">
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Ninguna sesión perdida esta semana.' : null}>
        <ul className="today__list">
          {items.map(item => (
            <li key={item.id} className="today__row">
              <div className="today__row-main">
                <ClientLink id={item.clientId} name={item.clientName} />
                <span className="today__row-detail">{item.title}</span>
              </div>
              <span className="today__item-date">{relativeDay(item.dayKey, todayKey)}</span>
            </li>
          ))}
        </ul>
      </BlockState>
    </Card>
  );
}

/* 4. Adherencia ──────────────────────────────────────────── */
export function AdherenceCard({ state, error, metrics, onRetry }) {
  const rows = metrics?.clients || [];
  const total = metrics?.aggregate?.adherencePercentage;
  return (
    <Card id="today-adherence" icon={ChartColumn} title="Adherencia" subtitle={
      state === 'ready' && total !== null && total !== undefined
        ? `Últimos 30 días · ${Math.round(total)}% de sesiones completadas en total.`
        : 'Últimos 30 días.'
    }>
      <BlockState state={state} error={error} onRetry={onRetry} empty={rows.length === 0 ? 'Sin sesiones programadas en los últimos 30 días.' : null}>
        <ul className="today__bars">
          {rows.map(row => {
            const pct = Math.round(row.adherence || 0);
            const tone = pct >= 80 ? 'good' : pct >= 50 ? 'mid' : 'low';
            return (
              <li key={row.clientId} className="today__bar-row">
                <div className="today__bar-label">
                  <ClientLink id={row.clientId} name={row.clientName} />
                  <span className="today__bar-value">{pct}% <span className="today__bar-count">({row.completed}/{row.eligible})</span></span>
                </div>
                <div className="today__bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
                  aria-label={`Adherencia de ${row.clientName}: ${pct}%, ${row.completed} de ${row.eligible} sesiones`}>
                  <span className={`today__bar-fill today__bar-fill--${tone}`} style={{ width: `${Math.max(pct, 2)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </BlockState>
    </Card>
  );
}
