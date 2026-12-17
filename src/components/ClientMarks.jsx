import { useEffect, useMemo, useState, useCallback } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import { storage } from '../services/storage';
import { toast } from '../utils/toast';
import { MARK_SOURCES } from '../utils/marks';
import { formatDayKey, toDateKey } from '../utils/dateUtils';
import { sortByName } from '../utils/exerciseCatalog';
import FilterSelect from './ui/FilterSelect';
import SegmentedControl from './ui/SegmentedControl';
import LineChart from './charts/LineChart';
import { recentRecords } from '../utils/clientSummary';
import './ClientMarks.css';

const fmtKg = (v) => `${String(Number(v)).replace('.', ',')} kg`;

/* Marcas (1RM) de un cliente: la última de cada ejercicio con su fecha y
   origen (test o entrenador) y, desplegable, las anteriores. El entrenador u
   owner añade marcas nuevas (nunca se sobrescribe la anterior: queda en el
   historial); el deportista solo las ve (`readOnly`). */
export default function ClientMarks({ clientId, readOnly = false, onLoaded }) {
  const [state, setState] = useState('loading'); // loading | ready | error
  const [data, setData] = useState({ marks: [], map: new Map() });
  const [exercises, setExercises] = useState([]);
  const [open, setOpen] = useState({});
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ exerciseId: null, value: '', date: toDateKey(new Date()) });
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState('tabla'); // tabla | records | puntos
  const [dotsEx, setDotsEx] = useState(null);

  const load = useCallback(async () => {
    try {
      const [markData, exList] = await Promise.all([
        storage.getClientMarkData(clientId),
        storage.getExercises()
      ]);
      setData(markData);
      setExercises(exList);
      setState('ready');
      onLoaded?.(markData);
    } catch (err) {
      console.error('Error cargando las marcas', err);
      setState('error');
    }
  }, [clientId, onLoaded]);

  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() =>
    [...data.map.values()].sort((a, b) => (a.exerciseName || '').localeCompare(b.exerciseName || '', 'es', { sensitivity: 'base' })),
  [data]);

  // Récord de cada ejercicio: la marca más alta de todas, y si es de las últimas 8 semanas.
  const records = useMemo(() => {
    const fresh = new Set(recentRecords(data.marks || [], toDateKey(new Date())).map(r => `${r.exerciseId}|${r.value}`));
    return rows.map(r => {
      const best = [r.latest, ...r.history].reduce((a, b) => (Number(b.value) > Number(a.value) ? b : a));
      return { ...r, best, isNew: fresh.has(`${r.exerciseId}|${Number(best.value)}`) };
    });
  }, [rows, data]);
  const dotsRow = rows.find(r => String(r.exerciseId) === String(dotsEx)) || rows[0];
  const dotsPoints = dotsRow ? [dotsRow.latest, ...dotsRow.history]
    .map(m => ({ date: String(m.date).slice(0, 10), value: Number(m.value) }))
    .sort((a, b) => a.date.localeCompare(b.date)) : [];

  const exerciseOptions = useMemo(() =>
    sortByName(exercises).map(ex => ({ value: String(ex.id), label: ex.name })),
  [exercises]);

  const handleSave = async (e) => {
    e.preventDefault();
    const value = Number(String(form.value).replace(',', '.'));
    const ex = exercises.find(x => String(x.id) === String(form.exerciseId));
    if (!ex) return toast.error('Elige el ejercicio.');
    if (!(value > 0) || value > 1000) return toast.error('Escribe un 1RM válido en kg.');
    if (!form.date) return toast.error('Elige la fecha.');
    setSaving(true);
    try {
      await storage.saveClientMark({ clientId, exerciseId: ex.id, exerciseName: ex.name, value, date: form.date });
      toast.success('Marca guardada');
      setAdding(false);
      setForm({ exerciseId: null, value: '', date: toDateKey(new Date()) });
      await load();
    } catch (err) {
      toast.error(err.message || 'No se pudo guardar la marca.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (mark, name) => {
    if (!window.confirm(`¿Eliminar la marca de ${fmtKg(mark.value)} de ${name}?`)) return;
    try {
      await storage.deleteClientMark(mark.id);
      await load();
    } catch (err) {
      toast.error(err.message || 'No se pudo eliminar la marca.');
    }
  };

  const sourceOf = (m) => MARK_SOURCES[m.source] || MARK_SOURCES.coach;
  // Solo las anotadas a mano se pueden borrar; las de test se gestionan en Valoraciones.
  const canDelete = (m) => !readOnly && m.source !== 'test';

  return (
    <section className="mk" aria-label="Marcas (1RM)">
      <div className="mk__toolbar">
        <p className="mk__count">
          <strong>{rows.length}</strong> ejercicio{rows.length === 1 ? '' : 's'} con marca
        </p>
        {rows.length > 0 && (
          <SegmentedControl size="sm" ariaLabel="Cómo ver las marcas" value={view} onChange={setView}
            options={[{ value: 'tabla', label: 'Marcas' }, { value: 'records', label: 'Récords' }, { value: 'puntos', label: 'Puntos' }]} />
        )}
        {!readOnly && !adding && (
          <button type="button" className="mk__btn mk__btn--primary" onClick={() => setAdding(true)}>
            <Plus size={14} strokeWidth={2.25} aria-hidden="true" />
            Añadir marca
          </button>
        )}
      </div>

      {adding && !readOnly && (
        <form className="mk__form" onSubmit={handleSave}>
          <div className="mk__field mk__field--ex">
            <label className="mk__label">Ejercicio</label>
            <FilterSelect
              className="fsel--field"
              ariaLabel="Ejercicio de la marca"
              placeholder="Elige un ejercicio"
              searchPlaceholder="Buscar ejercicio…"
              clearable={false}
              value={form.exerciseId}
              options={exerciseOptions}
              onChange={v => setForm(f => ({ ...f, exerciseId: v }))}
            />
          </div>
          <div className="mk__field">
            <label className="mk__label" htmlFor="mk-value">1RM (kg)</label>
            <input id="mk-value" className="mk__input" inputMode="decimal" placeholder="100" value={form.value} onChange={e => setForm(f => ({ ...f, value: e.target.value }))} />
          </div>
          <div className="mk__field">
            <label className="mk__label" htmlFor="mk-date">Fecha</label>
            <input id="mk-date" type="date" className="mk__input" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
          </div>
          <div className="mk__form-actions">
            <button type="submit" className="mk__btn mk__btn--primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
            <button type="button" className="mk__btn" onClick={() => setAdding(false)}>
              <X size={14} strokeWidth={2} aria-hidden="true" />
              Cancelar
            </button>
          </div>
        </form>
      )}

      {state === 'loading' && <p className="mk__state" role="status">Cargando marcas…</p>}
      {state === 'error' && (
        <p className="mk__state" role="alert">No se pudieron cargar las marcas. <button type="button" className="mk__btn" onClick={load}>Reintentar</button></p>
      )}
      {state === 'ready' && rows.length === 0 && (
        <p className="mk__state">Todavía no hay marcas.</p>
      )}

      {state === 'ready' && rows.length > 0 && view === 'records' && (
        <div className="mk__table" role="table" aria-label="Récords de 1RM">
          <div className="mk__row mk__row--head" role="row">
            <span role="columnheader">Ejercicio</span>
            <span role="columnheader" className="mk__num">Récord</span>
            <span role="columnheader">Fecha</span>
            <span role="columnheader">Origen</span>
            <span role="columnheader" className="mk__cell-end" />
          </div>
          {records.map(r => (
            <div key={r.exerciseId} className="mk__row" role="row">
              <span className="mk__name" role="cell">{r.exerciseName}</span>
              <span className="mk__num mk__kg" role="cell">{fmtKg(r.best.value)}</span>
              <span role="cell" className="mk__muted">{formatDayKey(r.best.date)}</span>
              <span role="cell" className="mk__muted">{sourceOf(r.best)}</span>
              <span role="cell" className="mk__cell-end mk__muted">{r.isNew ? 'Nuevo' : ''}</span>
            </div>
          ))}
        </div>
      )}

      {state === 'ready' && rows.length > 0 && view === 'puntos' && dotsRow && (
        <div className="mk__dots">
          <FilterSelect className="fsel--field" ariaLabel="Ejercicio del gráfico" clearable={false} searchPlaceholder="Buscar ejercicio…"
            value={String(dotsRow.exerciseId)} options={rows.map(r => ({ value: String(r.exerciseId), label: r.exerciseName }))} onChange={v => v && setDotsEx(v)} />
          <LineChart points={[]} marks={dotsPoints} unit="kg" formatValue={(v) => fmtKg(v)} formatDate={formatDayKey} height={150} ariaLabel={`Marcas de 1RM de ${dotsRow.exerciseName}`} />
        </div>
      )}

      {state === 'ready' && rows.length > 0 && view === 'tabla' && (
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
            const hasHistory = r.history.length > 0;
            return (
              <div key={r.exerciseId} className="mk__group" role="rowgroup">
                <div className="mk__row" role="row">
                  <span className="mk__name" role="cell">{r.exerciseName}</span>
                  <span className="mk__num mk__kg" role="cell">{fmtKg(r.latest.value)}</span>
                  <span role="cell" className="mk__muted">{formatDayKey(r.latest.date)}</span>
                  <span role="cell" className="mk__muted">{sourceOf(r.latest)}</span>
                  <span role="cell" className="mk__cell-end">
                    {canDelete(r.latest) && (
                      <button type="button" className="mk__icon" onClick={() => handleDelete(r.latest, r.exerciseName)} title="Eliminar esta marca" aria-label={`Eliminar la marca de ${r.exerciseName}`}>
                        <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
                      </button>
                    )}
                    {hasHistory && (
                      <button
                        type="button"
                        className="mk__toggle"
                        onClick={() => setOpen(o => ({ ...o, [r.exerciseId]: !o[r.exerciseId] }))}
                        aria-expanded={isOpen}
                        aria-label={`${isOpen ? 'Ocultar' : 'Ver'} las marcas anteriores de ${r.exerciseName}`}
                      >
                        {isOpen ? <ChevronDown size={14} strokeWidth={2} aria-hidden="true" /> : <ChevronRight size={14} strokeWidth={2} aria-hidden="true" />}
                        {r.history.length}
                      </button>
                    )}
                  </span>
                </div>
                {isOpen && r.history.map(m => (
                  <div key={m.id} className="mk__row mk__row--old" role="row">
                    <span role="cell" className="mk__muted">Anterior</span>
                    <span className="mk__num" role="cell">{fmtKg(m.value)}</span>
                    <span role="cell" className="mk__muted">{formatDayKey(m.date)}</span>
                    <span role="cell" className="mk__muted">{sourceOf(m)}</span>
                    <span role="cell" className="mk__cell-end">
                      {canDelete(m) && (
                        <button type="button" className="mk__icon" onClick={() => handleDelete(m, r.exerciseName)} title="Eliminar esta marca" aria-label={`Eliminar la marca anterior de ${r.exerciseName}`}>
                          <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
                        </button>
                      )}
                    </span>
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
