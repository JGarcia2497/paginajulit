import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { storage } from '../services/storage';
import { MARK_SOURCES } from '../utils/marks';
import { formatDayKey } from '../utils/dateUtils';
import { fmtNum, setText } from '../utils/tracking';
import './ClientMarks.css';

const fmtKg = (v) => `${fmtNum(Math.round(Number(v) * 10) / 10)} kg`;
const sourceOf = (m) => (m.source === 'coach' || !MARK_SOURCES[m.source] ? 'Entrenador' : MARK_SOURCES[m.source]);

/* Marcas (1RM) en el portal del deportista, solo lectura: la última de cada
   ejercicio y, desplegable, las anteriores. El entrenador las gestiona en la
   tarjeta Seguimiento de la ficha (tracking/TrackingCard). */
export default function ClientMarks({ clientId }) {
  const [state, setState] = useState('loading'); // loading | ready | error
  const [data, setData] = useState({ map: new Map() });
  const [open, setOpen] = useState({});

  const load = useCallback(async () => {
    try {
      setData(await storage.getClientMarkData(clientId));
      setState('ready');
    } catch (err) {
      console.error('Error cargando las marcas', err);
      setState('error');
    }
  }, [clientId]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() =>
    [...data.map.values()].sort((a, b) => (a.exerciseName || '').localeCompare(b.exerciseName || '', 'es', { sensitivity: 'base' })),
  [data]);

  const cells = (m) => (
    <>
      <span className="mk__num mk__kg" role="cell">{fmtKg(m.value)}</span>
      <span role="cell" className="mk__muted">{formatDayKey(m.date)}{setText(m) ? ` · ${setText(m)}` : ''}</span>
      <span role="cell" className="mk__muted">{sourceOf(m)}</span>
    </>
  );

  return (
    <section className="mk" aria-label="Marcas (1RM)">
      {state === 'loading' && <p className="mk__state" role="status">Cargando marcas…</p>}
      {state === 'error' && (
        <p className="mk__state" role="alert">No se pudieron cargar las marcas. <button type="button" className="mk__btn" onClick={load}>Reintentar</button></p>
      )}
      {state === 'ready' && rows.length === 0 && <p className="mk__state">Todavía no hay marcas.</p>}
      {state === 'ready' && rows.length > 0 && (
        <div className="mk__table" role="table" aria-label="Marcas de 1RM">
          <div className="mk__row mk__row--head" role="row">
            <span role="columnheader">Ejercicio</span>
            <span role="columnheader" className="mk__num">1RM</span>
            <span role="columnheader">Fecha</span>
            <span role="columnheader">Origen</span>
            <span role="columnheader" className="mk__cell-end">Anteriores</span>
          </div>
          {rows.map(r => {
            const isOpen = !!open[r.exerciseId];
            return (
              <div key={r.exerciseId} className="mk__group" role="rowgroup">
                <div className="mk__row" role="row">
                  <span className="mk__name" role="cell">{r.exerciseName}</span>
                  {cells(r.latest)}
                  <span role="cell" className="mk__cell-end">
                    {r.history.length > 0 && (
                      <button type="button" className="mk__toggle" onClick={() => setOpen(o => ({ ...o, [r.exerciseId]: !o[r.exerciseId] }))}
                        aria-expanded={isOpen} aria-label={`${isOpen ? 'Ocultar' : 'Ver'} las marcas anteriores de ${r.exerciseName}`}>
                        {isOpen ? <ChevronDown size={14} strokeWidth={2} aria-hidden="true" /> : <ChevronRight size={14} strokeWidth={2} aria-hidden="true" />}
                        {r.history.length}
                      </button>
                    )}
                  </span>
                </div>
                {isOpen && r.history.map(m => (
                  <div key={m.id} className="mk__row mk__row--old" role="row">
                    <span role="cell" className="mk__muted">Anterior</span>
                    {cells(m)}
                    <span role="cell" />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
