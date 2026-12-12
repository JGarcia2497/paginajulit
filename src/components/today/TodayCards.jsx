import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, TriangleAlert, CalendarX, ChartColumn, Eye, Send, ChevronDown, Dumbbell, CalendarPlus } from 'lucide-react';
import { SESSION_STATES } from '../../utils/sessionStatus';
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

/* Tarjeta plegable: el título es el botón que la pliega (se recuerda en el
   navegador, ver TodayDashboard). Plegada solo enseña título y contador. */
function Card({ icon: Icon, title, count, subtitle, help, children, id, collapsed = false, onToggle }) {
  return (
    <section id={id} className={`today__card ${collapsed ? 'today__card--collapsed' : ''}`} aria-labelledby={`${id}-title`}>
      <header className="today__card-head">
        <h2 id={`${id}-title`} className="today__card-title">
          <button
            type="button"
            className="today__card-toggle"
            aria-expanded={!collapsed}
            aria-controls={`${id}-body`}
            onClick={onToggle}
            title={help ? `${help}\n${collapsed ? 'Desplegar' : 'Plegar'}` : (collapsed ? 'Desplegar' : 'Plegar')}
          >
            <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
            <span className="today__card-name">{title}</span>
            {subtitle && <span className="today__card-sub">{subtitle}</span>}
            {typeof count === 'number' && <span className="today__count">{count}</span>}
            <ChevronDown size={16} strokeWidth={2} className="today__card-chevron" aria-hidden="true" />
          </button>
        </h2>
      </header>
      {!collapsed && <div id={`${id}-body`} className="today__card-body">{children}</div>}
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

export function ReviewCard({ state, error, items, todayKey, onReply, onMarkSeen, onRetry, collapsed, onToggle }) {
  return (
    <Card id="today-review" icon={MessageSquare} title="Por revisar" count={state === 'ready' ? items.length : undefined}
      subtitle="30 días" help="Sesiones completadas en los últimos 30 días sin feedback ni marca de vista."
      collapsed={collapsed} onToggle={onToggle}>
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Todo revisado.' : null}>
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
export function DiscomfortCard({ state, error, items, todayKey, onRetry, collapsed, onToggle }) {
  return (
    <Card id="today-discomfort" icon={TriangleAlert} title="Molestias" count={state === 'ready' ? items.length : undefined}
      subtitle="7 días" help="Molestias marcadas por los deportistas en los últimos 7 días."
      collapsed={collapsed} onToggle={onToggle}>
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Nadie ha marcado molestias.' : null}>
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
export function MissedCard({ state, error, items, todayKey, onRetry, collapsed, onToggle }) {
  return (
    <Card id="today-missed" icon={CalendarX} title="Perdidas" count={state === 'ready' ? items.length : undefined}
      subtitle="7 días" help="Sesiones sin hacer de los últimos 7 días (las canceladas no cuentan)."
      collapsed={collapsed} onToggle={onToggle}>
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Ninguna sesión perdida.' : null}>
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
export function AdherenceCard({ state, error, metrics, onRetry, collapsed, onToggle }) {
  const rows = metrics?.clients || [];
  const total = metrics?.aggregate?.adherencePercentage;
  return (
    <Card id="today-adherence" icon={ChartColumn} title="Adherencia"
      subtitle={state === 'ready' && total !== null && total !== undefined ? `30 días · ${Math.round(total)}%` : '30 días'}
      help="Sesiones completadas sobre programadas en los últimos 30 días (sin contar las canceladas)."
      collapsed={collapsed} onToggle={onToggle}>
      <BlockState state={state} error={error} onRetry={onRetry} empty={rows.length === 0 ? 'Sin sesiones en los últimos 30 días.' : null}>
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

/* 5. Hoy entrenan ───────────────────────────────────────── */
export function TrainingTodayCard({ state, error, items, onOpen, onRetry, collapsed, onToggle }) {
  const active = items.filter(i => i.state !== 'cancelled');
  return (
    <Card id="today-training" icon={Dumbbell} title="Hoy entrenan" count={state === 'ready' ? active.length : undefined}
      help="Deportistas con sesión hoy. Pulsa una para abrirla, reprogramarla o cancelarla."
      collapsed={collapsed} onToggle={onToggle}>
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Nadie tiene sesión hoy.' : null}>
        <ul className="today__list today__list--rows">
          {items.map(item => (
            <li key={item.id}>
              <button type="button" className={`today__srow today__srow--${item.state}`}
                onClick={(e) => onOpen(item, e.currentTarget.getBoundingClientRect())}
                aria-label={`${item.clientName}: ${item.title}, ${SESSION_STATES[item.state]?.label}. Abrir menú de la sesión`}>
                <span className="today__srow-bar" style={{ background: SESSION_STATES[item.state]?.color }} aria-hidden="true" />
                <span className="today__row-main">
                  <span className="today__srow-name">{item.clientName}</span>
                  <span className="today__row-detail">{item.title}</span>
                </span>
                <span className="today__srow-state">{SESSION_STATES[item.state]?.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </BlockState>
    </Card>
  );
}

/* 6. Sin sesiones por delante ───────────────────────────── */
export function NoUpcomingCard({ state, error, items, onAssign, onRetry, collapsed, onToggle }) {
  return (
    <Card id="today-upcoming" icon={CalendarPlus} title="Sin sesiones por delante" count={state === 'ready' ? items.length : undefined}
      subtitle="7 días" help="Clientes activos sin nada asignado en los próximos 7 días o cuyo programa termina en esos días."
      collapsed={collapsed} onToggle={onToggle}>
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Todos tienen sesiones por delante.' : null}>
        <ul className="today__list">
          {items.map(item => (
            <li key={item.clientId} className="today__row">
              <div className="today__row-main">
                <ClientLink id={item.clientId} name={item.clientName} />
                <span className="today__row-detail">{item.reason}</span>
              </div>
              <button type="button" className="el__btn el__btn--ghost today__mini-btn" onClick={() => onAssign(item.clientId)}
                aria-label={`Asignar sesión a ${item.clientName}`}>
                Asignar
              </button>
            </li>
          ))}
        </ul>
      </BlockState>
    </Card>
  );
}

/* Contadores de arriba ───────────────────────────────────── */
export function TodayCounters({ items, onJump }) {
  return (
    <ul className="today__counters" aria-label="Resumen">
      {items.map(c => (
        <li key={c.id}>
          <button type="button" className="today__counter" onClick={() => onJump(c.target)}
            aria-label={`${c.label}: ${c.value ?? 'cargando'}. Ir a la tarjeta`}>
            <span className="today__counter-value">{c.value ?? '–'}</span>
            <span className="today__counter-label">{c.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
