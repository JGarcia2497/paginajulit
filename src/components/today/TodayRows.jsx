import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, MessageSquare, Send, TriangleAlert, Users } from 'lucide-react';
import { SESSION_STATES } from '../../utils/sessionStatus';
import { discomfortSummary, hasDiscomfort, cardioTotalsText } from '../../utils/workoutResult';
import { fmtScore, wellnessScore } from '../../utils/wellness';
import { checkinSummary } from '../../utils/checkins';
import MessageButtons from '../ui/MessageButtons';
import { relativeDay, formatLongDay } from './todayUtils';

/* Filas de las tarjetas de Hoy. Las mismas sirven en la tarjeta y en su
   ventana ampliada: 26 px en una línea (barrita, cliente, detalle en gris y
   dato a la derecha); las de "Por revisar", dos líneas y 40 px. */

function ClientLink({ id, name, tab }) {
  if (!id) return <span className="trow__name">{name}</span>;
  return (
    <Link className="trow__name trow__name--link" title={name} to={`/coach/clients?cliente=${encodeURIComponent(id)}${tab ? `&tab=${tab}` : ''}`}>
      {name}
    </Link>
  );
}

const Bar = ({ color }) => <span className="trow__bar" style={{ background: color }} aria-hidden="true" />;

/* Hoy entrenan: toda la fila abre el menú de la sesión. */
export function TrainingRow({ item, onOpen }) {
  const st = SESSION_STATES[item.state];
  if (item.type === 'team') {
    return (
      <button type="button" className={`trow trow--btn trow--${item.state}`} aria-haspopup="dialog"
        onClick={(e) => onOpen(item, e.currentTarget.getBoundingClientRect())}
        title={`${item.teamName} · ${item.title} · ${item.done}/${item.total} hechas`}
        aria-label={`Equipo ${item.teamName}: ${item.title}, ${item.done} de ${item.total} hechas. Ver el equipo`}>
        <Bar color={st?.color} />
        <Users size={13} strokeWidth={2.25} className="trow__team" aria-hidden="true" />
        <span className="trow__name">{item.teamName}</span>
        <span className="trow__detail">{item.title}</span>
        <span className="trow__data">{item.done}/{item.total} hechas</span>
      </button>
    );
  }
  return (
    <button type="button" className={`trow trow--btn trow--${item.state}`} aria-haspopup="menu"
      onClick={(e) => onOpen(item, e.currentTarget.getBoundingClientRect())}
      title={`${item.clientName} · ${item.title} · ${st?.label}`}
      aria-label={`${item.clientName}: ${item.title}, ${st?.label}. Abrir menú de la sesión`}>
      <Bar color={st?.color} />
      <span className="trow__name">{item.clientName}</span>
      <span className="trow__detail">{item.title}</span>
      <span className="trow__data">{st?.label}</span>
    </button>
  );
}

export function DiscomfortRow({ item, todayKey }) {
  const n = item.result.discomfortIntensity;
  // La intensidad va a la derecha: se quita del final del resumen.
  const where = discomfortSummary(item.result).replace(/ · \d+\/10$/, '');
  return (
    <div className="trow">
      <Bar color={n >= 7 ? 'var(--red)' : 'var(--gold)'} />
      <ClientLink id={item.clientId} name={item.clientName} />
      <span className="trow__detail" title={where}>{where}</span>
      <span className="trow__data"><strong aria-label={`Intensidad ${n} de 10`}>{n}/10</strong> · {relativeDay(item.dayKey, todayKey)}</span>
    </div>
  );
}

/* Perdidas: el nombre lleva a la ficha y la sesión abre su menú (reprogramar,
   cancelar, borrar). */
export function MissedRow({ item, todayKey, client, onOpen }) {
  return (
    <div className="trow">
      <Bar color={SESSION_STATES.missed.color} />
      <ClientLink id={item.clientId} name={item.clientName} />
      <button type="button" className="trow__detail trow__detail--btn" aria-haspopup="menu"
        onClick={(e) => onOpen(item, e.currentTarget.getBoundingClientRect())}
        title={`${item.title} · Abrir menú de la sesión`} aria-label={`${item.title}, sesión perdida de ${item.clientName}. Abrir menú`}>
        {item.title}
      </button>
      {client && (
        <MessageButtons client={client} template="sessionMissed" vars={{ sesion: item.title, dia: formatLongDay(item.dayKey) }} compact className="trow__msg" />
      )}
      <span className="trow__data">{relativeDay(item.dayKey, todayKey)}</span>
    </div>
  );
}

export function AdherenceRow({ item }) {
  const pct = Math.round(item.adherence || 0);
  const color = pct >= 80 ? 'var(--green)' : pct >= 50 ? 'var(--yellow)' : 'var(--orange)';
  return (
    <div className="trow">
      <Bar color={color} />
      <ClientLink id={item.clientId} name={item.clientName} />
      <span className="trow__meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
        aria-label={`Adherencia de ${item.clientName}: ${pct}%, ${item.completed} de ${item.eligible} sesiones`}>
        <span style={{ width: `${Math.max(pct, 2)}%`, background: color }} />
      </span>
      <span className="trow__data trow__data--pct"><strong>{pct}%</strong> ({item.completed}/{item.eligible})</span>
    </div>
  );
}

// Respuestas a medias, por elemento: si se cierra la ventana ampliada (o se
// pasa de la tarjeta a la ventana) no se pierde lo escrito.
const drafts = new Map();

const val = (v) => (v !== null && v !== undefined && v !== '' ? v : '—');

/* Lo que se enseña de cada elemento de "Por revisar" (sesión o check-in). */
function reviewInfo(item) {
  if (item.kind === 'checkin') {
    const c = item.checkin;
    const score = wellnessScore(c.wellness);
    const detail = [score !== null ? `Bienestar ${fmtScore(score)}` : '', checkinSummary(c)].filter(Boolean).join(' · ') || 'Check-in enviado';
    return { id: `ci-${c.id}`, label: 'Check-in', tab: 'seguimiento', detail, tooltip: detail, pain: '', seen: `Marcar como visto el check-in de ${item.clientName}` };
  }
  const r = item.result;
  // Cardio: tiempo, distancia y FC además del RPE (el RIR solo si lo hay).
  const cardio = cardioTotalsText(r.cardioTotals);
  const effort = cardio
    ? [`RPE ${val(r.feedbackRpe)}`, cardio, r.feedbackRir != null && r.feedbackRir !== '' ? `RIR ${r.feedbackRir}` : ''].filter(Boolean).join(' · ')
    : [`RPE ${val(r.feedbackRpe)}`, `RIR ${val(r.feedbackRir)}`].join(' · ');
  const pain = hasDiscomfort(r) ? discomfortSummary(r) : '';
  const notes = r.feedbackNotes ? `“${r.feedbackNotes}”` : '';
  return {
    id: `se-${r.id}`, label: 'Sesión', pain,
    detail: [item.title, effort, notes].filter(Boolean).join(' · '),
    tooltip: [item.title, effort, pain && `Molestia: ${pain}`, notes].filter(Boolean).join('\n'),
    seen: `Marcar como vista la sesión de ${item.clientName}`,
  };
}

export function ReviewRow({ item, todayKey, onSeen, onReply }) {
  const info = reviewInfo(item);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => drafts.get(info.id) || '');
  const [busy, setBusy] = useState(false);
  const rowRef = useRef(null);
  const fieldRef = useRef(null);
  const fieldId = `reply-${info.id}`;

  const write = (v) => { setText(v); if (v) drafts.set(info.id, v); else drafts.delete(info.id); };
  const run = async (fn) => {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };

  // El cuadro se abre dentro de la tarjeta, que no cambia de alto: se mueve su
  // scroll lo justo para verlo entero.
  useLayoutEffect(() => {
    if (!open) return;
    fieldRef.current?.focus({ preventScroll: true });
    rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  return (
    <div ref={rowRef} className={`trow2 ${open ? 'trow2--open' : ''}`}>
      <div className="trow2__line">
        <Bar color={info.pain || item.low ? 'var(--orange)' : item.kind === 'checkin' ? 'var(--accent)' : 'var(--green)'} />
        <div className="trow2__main">
          <span className="trow2__top">
            <ClientLink id={item.clientId} name={item.clientName} tab={info.tab} />
            <span className="trow2__kind">{info.label}</span>
            <span className="trow__data">{relativeDay(item.dayKey, todayKey)}</span>
          </span>
          <span className="trow__detail" title={info.tooltip}>
            {item.low && <span className="trow2__kind trow2__kind--low">Bienestar bajo</span>}
            {item.record && <span className="trow2__kind trow2__kind--record">Posible récord</span>}
            {info.pain && <TriangleAlert size={12} strokeWidth={2} className="trow2__pain" aria-label={`Molestia: ${info.pain}`} />}
            {info.detail}
          </span>
        </div>
        <span className="trow2__actions">
          <button type="button" className="trow2__btn" onClick={() => run(() => onSeen(item))} disabled={busy}
            aria-label={info.seen} title={item.kind === 'checkin' ? 'Marcar como visto' : 'Marcar como vista'}>
            <Eye size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button type="button" className="trow2__btn trow2__btn--primary" onClick={() => setOpen(v => !v)} disabled={busy}
            aria-label={`Responder a ${item.clientName}`} title="Responder" aria-expanded={open}>
            <MessageSquare size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </span>
      </div>
      {open && (
        <form className="trow2__reply" onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) run(async () => { if (await onReply(item, text.trim())) drafts.delete(info.id); });
        }}>
          <label className="sr-only" htmlFor={fieldId}>Respuesta para {item.clientName}</label>
          <textarea ref={fieldRef} id={fieldId} className="el__input el__input--textarea" rows="2" value={text}
            onChange={e => write(e.target.value)} placeholder={`Respuesta para ${item.clientName}…`} />
          <div className="trow2__reply-actions">
            <button type="button" className="el__btn el__btn--ghost" onClick={() => { write(''); setOpen(false); }} disabled={busy}>Cancelar</button>
            <button type="submit" className="el__btn el__btn--primary" disabled={busy || !text.trim()}>
              <Send size={14} strokeWidth={1.75} aria-hidden="true" />
              {busy ? 'Enviando…' : 'Enviar'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
