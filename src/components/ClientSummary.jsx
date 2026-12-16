import { useCallback, useEffect, useMemo, useState } from 'react';
import { storage } from '../services/storage';
import { toDateKey } from '../utils/dateUtils';
import { sessionState, SESSION_STATES } from '../utils/sessionStatus';
import { formatShortDay } from './today/todayUtils';
import AssignmentDetailModal from './AssignmentDetailModal';
import './ClientSummary.css';

/* Pestaña "Resumen" de la ficha: lo que el entrenador necesita ver al abrirla.
   Cada bloque se oculta si aún no hay datos (sin tarjetas vacías). */

const shift = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return toDateKey(d); };

export default function ClientSummary({ client, onOpenTab }) {
  const [events, setEvents] = useState(null);
  const [detail, setDetail] = useState(null);
  const today = toDateKey(new Date());

  const load = useCallback(async () => {
    try {
      const evs = await storage.getCalendarEvents({ startDate: shift(-84), endDate: shift(120), clientId: client.id, includeCoachInfo: false });
      setEvents(evs);
    } catch (err) {
      console.error(err);
      setEvents([]);
    }
  }, [client.id]);

  useEffect(() => { load(); }, [load]);

  const sessions = useMemo(() => {
    const withState = (events || [])
      .filter(e => e.type === 'workout' || e.type === 'free_session')
      .map(e => ({ ...e, state: sessionState({ status: e.status, date: e.date, type: e.type }, today) }))
      .filter(e => e.state);
    const next = withState.filter(e => e.state === 'scheduled' && e.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 2);
    const last = withState.filter(e => e.state === 'completed').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    return { next, last };
  }, [events, today]);

  if (events === null) {
    return <div className="cs__skeleton" role="status" aria-label="Cargando el resumen"><span /><span /></div>;
  }

  const rows = [...sessions.next, ...sessions.last];
  return (
    <div className="cs">
      {rows.length > 0 && (
        <section className="cs__card" aria-label="Sesiones">
          <header className="cs__card-head">
            <h3 className="cs__card-title">Sesiones</h3>
            <button type="button" className="cs__link" onClick={() => onOpenTab('historial')}>Historial</button>
          </header>
          <ul className="cs__sessions">
            {rows.map(e => (
              <li key={e.id}>
                <button type="button" className="cs__session" onClick={() => e.type === 'workout' ? setDetail(e) : onOpenTab('historial')}>
                  <span className="cs__bar" style={{ background: SESSION_STATES[e.state].color }} aria-hidden="true" />
                  <span className="cs__session-date">{formatShortDay(e.date)}</span>
                  <span className="cs__session-name">{e.title}</span>
                  <span className="cs__session-aux">{e.state === 'completed' && e.rpe != null ? `RPE ${e.rpe}` : SESSION_STATES[e.state].label}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {rows.length === 0 && <p className="cs__empty">Todavía no hay sesiones de este cliente.</p>}

      {detail && (
        <AssignmentDetailModal event={detail} readOnly onClose={() => setDetail(null)} />
      )}
    </div>
  );
}
