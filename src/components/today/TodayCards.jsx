import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, TriangleAlert, CalendarX, ChartColumn, Eye, Send, ChevronDown, Dumbbell } from 'lucide-react';
import { SESSION_STATES } from '../../utils/sessionStatus';
import { discomfortSummary, hasDiscomfort, cardioTotalsText } from '../../utils/workoutResult';
import { relativeDay, formatLongDay } from './todayUtils';
import MessageButtons from '../ui/MessageButtons';
import { fmtScore, wellnessScore } from '../../utils/wellness';
import { checkinSummary } from '../../utils/checkins';

/* Tarjetas de la derecha de la pantalla Hoy. Cada una con sus estados de
   carga, vacío y error. */

export function ClientLink({ id, name, tab }) {
  if (!id) return <span>{name}</span>;
  return (
    <Link className="today__client-link" to={`/coach/clients?cliente=${encodeURIComponent(id)}${tab ? `&tab=${tab}` : ''}`}>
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

/* Lista con como mucho 5 filas; el resto se despliega con "Ver todas (N)". */
const MAX_ROWS = 5;

function LimitedList({ items, className = 'today__list', render }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, MAX_ROWS);
  return (
    <>
      <ul className={className}>{shown.map(render)}</ul>
      {items.length > MAX_ROWS && (
        <button type="button" className="today__more" onClick={() => setAll(v => !v)} aria-expanded={all}>
          {all ? 'Ver menos' : `Ver todas (${items.length})`}
        </button>
      )}
    </>
  );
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

  const val = (v) => (v !== null && v !== undefined && v !== '' ? v : '—');
  const r = item.result;
  // Cardio: tiempo, distancia y FC además del RPE (el RIR solo si lo hay).
  const cardio = cardioTotalsText(r.cardioTotals);
  const detail = cardio
    ? [`RPE ${val(r.feedbackRpe)}`, cardio, r.feedbackRir != null && r.feedbackRir !== '' ? `RIR ${r.feedbackRir}` : ''].filter(Boolean).join(' · ')
    : [`RPE ${val(r.feedbackRpe)}`, `RIR ${val(r.feedbackRir)}`].join(' · ');
  const pain = hasDiscomfort(r) ? discomfortSummary(r) : '';

  return (
    <li className={`today__row today__row--review ${open ? 'today__row--open' : ''}`}>
      <div className="today__row-line">
        <div className="today__row-main">
          <span className="today__row-top">
            <ClientLink id={item.clientId} name={item.clientName} />
            <span className="today__kind">Sesión</span>
            <span className="today__item-date">{relativeDay(item.dayKey, todayKey)}</span>
          </span>
          <span className="today__row-detail" title={[item.title, detail, pain && `Molestia: ${pain}`, r.feedbackNotes && `“${r.feedbackNotes}”`].filter(Boolean).join('\n')}>
            {pain && <TriangleAlert size={13} strokeWidth={2} className="today__pain" aria-label={`Molestia: ${pain}`} />}
            {item.title} · {detail}{r.feedbackNotes ? ` · “${r.feedbackNotes}”` : ''}
          </span>
        </div>
        {!open && (
          <span className="today__row-actions">
            <button type="button" className="today__icon-btn" onClick={() => run(() => onMarkSeen(item))} disabled={busy}
              aria-label={`Marcar como vista la sesión de ${item.clientName}`} title="Marcar como vista">
              <Eye size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button type="button" className="today__icon-btn today__icon-btn--primary" onClick={() => setOpen(true)} disabled={busy}
              aria-label={`Responder a ${item.clientName}`} title="Responder" aria-expanded={false}>
              <MessageSquare size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </span>
        )}
      </div>

      {open && (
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
            placeholder={`Feedback para ${item.clientName}…`}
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
      )}
    </li>
  );
}

export function ReviewCard({ state, error, items, todayKey, onReply, onMarkSeen, onReviewCheckin, onRetry, collapsed, onToggle }) {
  return (
    <Card id="today-review" icon={MessageSquare} title="Por revisar" count={state === 'ready' ? items.length : undefined}
      subtitle="30 días" help="Sesiones completadas y check-ins semanales de los últimos 30 días sin feedback ni marca de vista. Los de bienestar bajo van primero."
      collapsed={collapsed} onToggle={onToggle}>
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Todo revisado.' : null}>
        <LimitedList items={items} render={item => (item.kind === 'checkin'
          ? <CheckinItem key={`c-${item.checkin.id}`} item={item} todayKey={todayKey} onReview={onReviewCheckin} />
          : <ReviewItem key={`s-${item.result.id}`} item={item} todayKey={todayKey} onReply={onReply} onMarkSeen={onMarkSeen} />
        )} />
      </BlockState>
    </Card>
  );
}

/* 2. Molestias ───────────────────────────────────────────── */
export function DiscomfortCard({ state, error, items, todayKey, onRetry, collapsed, onToggle }) {
  return (
    <Card id="today-discomfort" icon={TriangleAlert} title="Molestias" count={state === 'ready' ? items.length : undefined}
      subtitle="7 días" help="Molestias marcadas por los clientes en los últimos 7 días."
      collapsed={collapsed} onToggle={onToggle}>
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Nadie ha marcado molestias.' : null}>
        <LimitedList items={items} render={item => (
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
        )} />
      </BlockState>
    </Card>
  );
}

/* 3. Sesiones perdidas ───────────────────────────────────── */
export function MissedCard({ state, error, items, todayKey, clientsById, onRetry, collapsed, onToggle }) {
  return (
    <Card id="today-missed" icon={CalendarX} title="Perdidas" count={state === 'ready' ? items.length : undefined}
      subtitle="7 días" help="Sesiones sin hacer de los últimos 7 días (las canceladas no cuentan)."
      collapsed={collapsed} onToggle={onToggle}>
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Ninguna sesión perdida.' : null}>
        <LimitedList items={items} render={item => (
            <li key={item.id} className="today__row">
              <div className="today__row-main">
                <ClientLink id={item.clientId} name={item.clientName} />
                <span className="today__row-detail">{item.title}</span>
                {clientsById?.get(String(item.clientId)) && (
                  <MessageButtons client={clientsById.get(String(item.clientId))} template="sessionMissed"
                    vars={{ sesion: item.title, dia: formatLongDay(item.dayKey) }} className="today__msg" />
                )}
              </div>
              <span className="today__item-date">{relativeDay(item.dayKey, todayKey)}</span>
            </li>
        )} />
      </BlockState>
    </Card>
  );
}

/* Check-ins por revisar ──────────────────────────────────── */
function CheckinItem({ item, todayKey, onReview }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const c = item.checkin;
  const score = wellnessScore(c.wellness);
  const summary = checkinSummary(c);
  const detail = [score !== null ? `Bienestar ${fmtScore(score)}` : '', summary].filter(Boolean).join(' · ');
  const run = async (reply) => {
    setBusy(true);
    try { await onReview(item, reply); } finally { setBusy(false); }
  };
  const fieldId = `ci-reply-${c.id}`;
  return (
    <li className={`today__row today__row--review ${open ? 'today__row--open' : ''}`}>
      <div className="today__row-line">
        <div className="today__row-main">
          <span className="today__row-top">
            <ClientLink id={item.clientId} name={item.clientName} tab="seguimiento" />
            <span className="today__kind">Check-in</span>
            {item.low && <span className="today__kind today__kind--low">Bienestar bajo</span>}
            <span className="today__item-date">{relativeDay(item.dayKey, todayKey)}</span>
          </span>
          <span className="today__row-detail" title={detail}>{detail || 'Check-in enviado'}</span>
        </div>
        {!open && (
          <span className="today__row-actions">
            <button type="button" className="today__icon-btn" onClick={() => run('')} disabled={busy}
              aria-label={`Marcar como visto el check-in de ${item.clientName}`} title="Marcar como visto">
              <Eye size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button type="button" className="today__icon-btn today__icon-btn--primary" onClick={() => setOpen(true)} disabled={busy}
              aria-label={`Responder a ${item.clientName}`} title="Responder" aria-expanded={false}>
              <MessageSquare size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </span>
        )}
      </div>
      {open && (
        <form className="today__reply" onSubmit={(e) => { e.preventDefault(); if (text.trim()) run(text.trim()); }}>
          <label className="sr-only" htmlFor={fieldId}>Respuesta para {item.clientName}</label>
          <textarea id={fieldId} className="el__input el__input--textarea" rows="3" value={text} onChange={e => setText(e.target.value)}
            placeholder={`Respuesta para ${item.clientName}…`} autoFocus />
          <div className="today__actions">
            <button type="button" className="el__btn el__btn--ghost" onClick={() => setOpen(false)} disabled={busy}>Cancelar</button>
            <button type="submit" className="el__btn el__btn--primary" disabled={busy || !text.trim()}>
              <Send size={15} strokeWidth={1.75} aria-hidden="true" />
              {busy ? 'Enviando…' : 'Enviar'}
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

/* Bienestar bajo ─────────────────────────────────────────── */
/* Carga alta ─────────────────────────────────────────────── */
/* Tests pendientes ───────────────────────────────────────── */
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
      help="Clientes con sesión hoy. Pulsa una para abrirla, reprogramarla o cancelarla."
      collapsed={collapsed} onToggle={onToggle}>
      <BlockState state={state} error={error} onRetry={onRetry} empty={items.length === 0 ? 'Nadie tiene sesión hoy.' : null}>
        <LimitedList items={items} className="today__list today__list--rows" render={item => (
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
        )} />
      </BlockState>
    </Card>
  );
}

/* 6. Sin sesiones por delante ───────────────────────────── */
/* Contadores de arriba: una línea cada uno (número y nombre), con barrita de
   3 px a la izquierda. Son enlaces a su tarjeta (ver jumpTo en TodayDashboard). */
export function TodayCounters({ items, onJump }) {
  return (
    <ul className="today__counters" aria-label="Resumen">
      {items.map(c => (
        <li key={c.id}>
          <a href={`#${c.target}`} className="today__counter" style={{ '--bar': c.color }}
            onClick={(e) => { e.preventDefault(); onJump(c.target); }}
            aria-label={`${c.label}: ${c.value ?? 'cargando'}. Ir a la tarjeta`}>
            <span className="today__counter-value">{c.value ?? '–'}</span>
            <span className="today__counter-label">{c.label}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
