import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, Plus, AlertTriangle, ChevronUp, ChevronDown } from 'lucide-react';
import FilterSelect from '../ui/FilterSelect';
import SegmentedControl from '../ui/SegmentedControl';
import { LOAD_TYPES, occurrences, cellKey, cellText, resolvedCellText, sessionLetter } from '../../utils/cycles';
import { oneRmOf } from '../../utils/marks';
import './CycleTable.css';

/* Pequeño panel para editar una casilla (series, reps, carga y RIR o RPE).
   Se pinta fijo junto a la casilla pulsada y se queda dentro de la pantalla. */
function CellEditor({ anchor, row, cell, label, onChange, onFillRow, onClear, onClose }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !anchor) return;
    const a = anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = Math.min(Math.max(8, a.left), window.innerWidth - w - 8);
    const below = a.bottom + 6;
    const top = below + h > window.innerHeight - 8 ? Math.max(8, a.top - h - 6) : below;
    setPos({ left, top });
  }, [anchor]);

  useEffect(() => {
    ref.current?.querySelector('input')?.focus();
    const onDown = (e) => { if (!ref.current?.contains(e.target) && !anchor?.contains(e.target)) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') { onClose(); anchor?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [anchor, onClose]);

  const set = (patch) => onChange({ ...cell, ...patch });
  const effort = cell.effort === 'rpe' ? 'rpe' : 'rir';
  const showLoad = row.loadType !== 'rir';

  return (
    <div
      ref={ref}
      className="cyt__editor"
      role="dialog"
      aria-label={`Editar ${label}`}
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
    >
      <div className="cyt__editor-title">{label}</div>
      <div className={`cyt__editor-grid ${showLoad ? '' : 'cyt__editor-grid--2'}`}>
        <label className="cyt__f">
          <span>Series</span>
          <input type="number" inputMode="numeric" min="1" max="30" value={cell.sets ?? ''} onChange={e => set({ sets: e.target.value === '' ? '' : Number(e.target.value) })} />
        </label>
        <label className="cyt__f">
          <span>Reps</span>
          <input type="text" inputMode="text" placeholder="8 o 8-10" value={cell.reps ?? ''} onChange={e => set({ reps: e.target.value })} />
        </label>
        {showLoad && (
          <label className="cyt__f">
            <span>{row.loadType === 'pct' ? '% del 1RM' : 'Carga (kg)'}</span>
            <input type="number" inputMode="decimal" step={row.loadType === 'pct' ? 1 : 0.5} min="0" value={cell.load ?? ''} onChange={e => set({ load: e.target.value === '' ? '' : Number(e.target.value) })} />
          </label>
        )}
        <div className="cyt__f">
          <span>Esfuerzo</span>
          <div className="cyt__effort">
            <SegmentedControl
              size="sm"
              ariaLabel="RIR o RPE"
              value={effort}
              onChange={v => set({ effort: v })}
              options={[{ value: 'rir', label: 'RIR' }, { value: 'rpe', label: 'RPE' }]}
            />
            <input type="number" inputMode="decimal" step="0.5" min="0" max="10" aria-label={effort === 'rpe' ? 'Valor de RPE' : 'Valor de RIR'} value={cell.effortValue ?? ''} onChange={e => set({ effortValue: e.target.value === '' ? '' : Number(e.target.value) })} />
          </div>
        </div>
      </div>
      <div className="cyt__editor-actions">
        <button type="button" className="cyt__link" onClick={onFillRow} title="Copia esta casilla en todas las apariciones de este ejercicio">Copiar a toda la fila</button>
        <button type="button" className="cyt__link cyt__link--danger" onClick={onClear}>Vaciar</button>
        <button type="button" className="cyt__done" onClick={() => { onClose(); anchor?.focus(); }}>Listo</button>
      </div>
    </div>
  );
}

/* Tabla del ciclo: filas = ejercicios, columnas = apariciones (S1-A, S1-B,
   S2-A…) agrupadas por semana. Primera columna y cabecera fijas al hacer
   scroll; todas las casillas del mismo ancho.
   - editable: se editan casillas, tipo de carga y filas; si no, solo se ve.
   - markMap + client: vista previa de un cliente: cada casilla enseña sus kg
     reales (los % del 1RM se calculan con sus Marcas). */
export default function CycleTable({ cycle, exerciseById, editable = false, onChange, markMap = null, client = null }) {
  const [editing, setEditing] = useState(null); // { rowId, key, el }
  const occs = occurrences(cycle);
  const weeks = Array.from({ length: cycle.weeks }, (_, i) => i + 1);

  const updateRow = (rowId, fn) => onChange({ ...cycle, rows: cycle.rows.map(r => (r.id === rowId ? fn(r) : r)) });
  const setCell = (rowId, key, cell) => updateRow(rowId, r => ({ ...r, cells: { ...r.cells, [key]: cell } }));
  const moveRow = (i, dir) => {
    const rows = [...cycle.rows];
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    onChange({ ...cycle, rows });
  };

  if (cycle.rows.length === 0) {
    return <p className="cyt__empty">El ciclo aún no tiene ejercicios. Añádelos desde el panel de la izquierda.</p>;
  }

  const editingRow = editing && cycle.rows.find(r => r.id === editing.rowId);
  const editingOcc = editing && occs.find(o => o.key === editing.key);

  return (
    <div className="cyt__scroll">
      <table className="cyt" style={{ '--cols': occs.length }}>
        <colgroup>
          <col className="cyt__col-ex" />
          {occs.map(o => <col key={o.key} className="cyt__col" />)}
        </colgroup>
        <thead>
          <tr className="cyt__weeks">
            <th className="cyt__corner" rowSpan={2} scope="col">Ejercicio</th>
            {weeks.map(w => (
              <th key={w} colSpan={cycle.perWeek} scope="colgroup" className="cyt__week">Semana {w}</th>
            ))}
          </tr>
          <tr className="cyt__occs">
            {occs.map(o => (
              <th key={o.key} scope="col" className={`cyt__occ ${o.session === 0 ? 'cyt__occ--first' : ''}`} title={`Semana ${o.week} · sesión ${sessionLetter(o.session)}`}>{o.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cycle.rows.map((row, i) => {
            const ex = exerciseById.get(String(row.exerciseId));
            const name = ex?.name || 'Ejercicio eliminado';
            const oneRm = markMap ? oneRmOf(markMap, row.exerciseId) : null;
            const missing = !!markMap && row.loadType === 'pct' && oneRm === null && Object.values(row.cells).some(c => c?.load !== '' && c?.load != null);
            return (
              <tr key={row.id}>
                <th scope="row" className="cyt__ex">
                  <div className="cyt__ex-main">
                    <span className="cyt__ex-name">{name}</span>
                    {editable && (
                      <span className="cyt__ex-tools">
                        <button type="button" className="cyt__icon" onClick={() => moveRow(i, -1)} disabled={i === 0} aria-label={`Subir ${name}`}><ChevronUp size={14} strokeWidth={2} aria-hidden="true" /></button>
                        <button type="button" className="cyt__icon" onClick={() => moveRow(i, 1)} disabled={i === cycle.rows.length - 1} aria-label={`Bajar ${name}`}><ChevronDown size={14} strokeWidth={2} aria-hidden="true" /></button>
                        <button type="button" className="cyt__icon cyt__icon--danger" onClick={() => onChange({ ...cycle, rows: cycle.rows.filter(r => r.id !== row.id) })} aria-label={`Quitar ${name}`} title="Quitar del ciclo"><Trash2 size={14} strokeWidth={2} aria-hidden="true" /></button>
                      </span>
                    )}
                  </div>
                  {editable ? (
                    <FilterSelect
                      size="sm"
                      className="fsel--field cyt__load-type"
                      ariaLabel={`Tipo de carga de ${name}`}
                      clearable={false}
                      value={row.loadType}
                      options={LOAD_TYPES}
                      onChange={v => updateRow(row.id, r => ({ ...r, loadType: v }))}
                    />
                  ) : (
                    <span className="cyt__ex-sub">
                      {LOAD_TYPES.find(l => l.value === row.loadType)?.label}
                      {missing && (
                        <span className="cyt__warn" title={`${client ? `${client.firstName} ${client.lastName}` : 'El cliente'} no tiene Marca (1RM) de este ejercicio: se enseña el %`}>
                          <AlertTriangle size={12} strokeWidth={2} aria-hidden="true" /> Sin Marca
                        </span>
                      )}
                    </span>
                  )}
                </th>
                {occs.map(o => {
                  const cell = row.cells[o.key];
                  const text = markMap ? resolvedCellText(row, cell, oneRm) : cellText(row, cell);
                  return (
                    <td key={o.key} className={`cyt__cell-td ${o.session === 0 ? 'cyt__occ--first' : ''}`}>
                      {editable ? (
                        <button
                          type="button"
                          className={`cyt__cell ${text ? '' : 'cyt__cell--empty'}`}
                          onClick={(e) => setEditing({ rowId: row.id, key: o.key, el: e.currentTarget })}
                          aria-label={`${name}, ${o.label}: ${text || 'vacío'}`}
                          title={text || 'Añadir'}
                        >
                          {text ? <span className="cyt__cell-text">{text}</span> : <Plus size={14} strokeWidth={2} aria-hidden="true" />}
                        </button>
                      ) : (
                        <span className="cyt__cell cyt__cell--static" title={text}><span className="cyt__cell-text">{text}</span></span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>

      {editable && editing && editingRow && (
        <CellEditor
          anchor={editing.el}
          row={editingRow}
          cell={editingRow.cells[editing.key] || {}}
          label={`${ex_name(exerciseById, editingRow)} · ${editingOcc?.label || ''}`}
          onChange={cell => setCell(editingRow.id, editing.key, cell)}
          onFillRow={() => updateRow(editingRow.id, r => ({
            ...r,
            cells: Object.fromEntries(occs.map(o => [o.key, { ...(r.cells[editing.key] || {}) }]))
          }))}
          onClear={() => updateRow(editingRow.id, r => { const cells = { ...r.cells }; delete cells[editing.key]; return { ...r, cells }; })}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

const ex_name = (exerciseById, row) => exerciseById.get(String(row.exerciseId))?.name || 'Ejercicio';

/* Aviso "N ejercicios sin Marca" de la vista previa de un cliente, con
   enlace a su ficha (pestaña Marcas). */
export function MissingMarksNotice({ count, client }) {
  if (!client || count === 0) return null;
  return (
    <p className="cyt__missing" role="status">
      <AlertTriangle size={14} strokeWidth={2} aria-hidden="true" />
      <strong>{count}</strong> ejercicio{count === 1 ? '' : 's'} sin Marca
      <Link to={`/coach/clients?cliente=${client.id}&pestana=marcas`}>Ir a la ficha de {client.firstName}</Link>
    </p>
  );
}

export { cellKey };
