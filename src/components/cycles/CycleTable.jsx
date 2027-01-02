import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, Plus, Minus, X, AlertTriangle, ChevronUp, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { ExerciseThumb } from '../builder/ExercisePanel';
import FilterSelect from '../ui/FilterSelect';
import SegmentedControl from '../ui/SegmentedControl';
import { LOAD_TYPES, occurrences, cellKey, cellText, resolvedCellText, sessionLetter, recomputeCycle, setCellValue, clearCell, followRules, copyToFollowing, ruleText, weekVolume } from '../../utils/cycles';
import { oneRmOf } from '../../utils/marks';
import './CycleTable.css';
import { useBackClose } from '../../hooks/useBackClose';

/* Campo de la ventana de edición con sus botones − / +. Está definido FUERA
   de CellEditor a propósito: si se creara dentro, se volvería a montar en
   cada tecla y el cursor saltaría a otro cuadro. */
function StepField({ label, value, onType, onStep, type = 'number', inputMode = 'decimal', placeholder, ariaLabel, inputRef }) {
  return (
    <div className="cyt__f">
      <span>{label}</span>
      <div className="cyt__step">
        <button type="button" tabIndex={-1} className="cyt__stepbtn" onClick={() => onStep(-1)} aria-label={`Menos ${ariaLabel || label}`}><Minus size={13} strokeWidth={2.25} aria-hidden="true" /></button>
        <input ref={inputRef} type={type} inputMode={inputMode} placeholder={placeholder} value={value ?? ''} aria-label={ariaLabel || label} onChange={e => onType(e.target.value)} />
        <button type="button" tabIndex={-1} className="cyt__stepbtn" onClick={() => onStep(1)} aria-label={`Más ${ariaLabel || label}`}><Plus size={13} strokeWidth={2.25} aria-hidden="true" /></button>
      </div>
    </div>
  );
}

const hasNum = (v) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v));
const bumpNum = (v, dir, step, min, max) => {
  const cur = hasNum(v) ? Number(v) : 0;
  const next = Math.round((cur + dir * step) * 100) / 100;
  return Math.min(max, Math.max(min, next));
};
/* Reps: "8" ±1; "8-10" ±1 en las dos. */
const bumpReps = (v, dir) => {
  const t = String(v ?? '').trim();
  const r = /^(\d+)\s*-\s*(\d+)$/.exec(t);
  if (r) return `${Math.max(1, Number(r[1]) + dir)}-${Math.max(1, Number(r[2]) + dir)}`;
  return String(Math.max(1, (/^\d+$/.test(t) ? Number(t) : 0) + dir));
};

/* Panel compacto para editar una casilla. Se pinta fijo junto a la casilla
   pulsada y se queda dentro de la pantalla. El foco solo se pone al abrirlo
   (antes se repetía en cada tecla y saltaba al primer cuadro). */
function CellEditor({ anchor, row, cell, manual, label, onChange, onFillNext, onClear, onFollow, onClose }) {
  const ref = useRef(null);
  const firstRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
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

  // El panel nace oculto hasta saber dónde va: el foco se pone cuando ya se ve.
  const focused = useRef(false);
  useEffect(() => {
    if (pos && !focused.current) {
      focused.current = true;
      firstRef.current?.focus();
      firstRef.current?.select?.();
    }
  }, [pos]);

  useEffect(() => {
    const onDown = (e) => { if (!ref.current?.contains(e.target) && !anchor?.contains(e.target)) closeRef.current(); };
    const onKey = (e) => { if (e.key === 'Escape') { closeRef.current(); anchor?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [anchor]);

  useBackClose(onClose);

  const set = (patch) => onChange({ ...cell, ...patch });
  const num = (raw) => (raw === '' ? '' : Number(raw));
  const effort = cell.effort === 'rpe' ? 'rpe' : 'rir';
  const showLoad = row.loadType !== 'rir';
  const pct = row.loadType === 'pct';

  return (
    <div
      ref={ref}
      className="cyt__editor"
      role="dialog"
      aria-label={`Editar ${label}`}
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}
    >
      <div className="cyt__editor-title">{label}{manual && <span className="cyt__tag" title="Esta casilla ya no sigue las reglas">manual</span>}</div>
      <div className="cyt__editor-grid">
        <StepField label="Series" inputRef={firstRef} value={cell.sets} onType={v => set({ sets: num(v) })} onStep={d => set({ sets: bumpNum(cell.sets, d, 1, 1, 30) })} />
        <StepField label="Reps" type="text" inputMode="text" placeholder="8 o 8-10" value={cell.reps} onType={v => set({ reps: v })} onStep={d => set({ reps: bumpReps(cell.reps, d) })} />
        {showLoad && (
          <StepField
            label={pct ? '% 1RM' : 'Carga (kg)'}
            ariaLabel={pct ? '% del 1RM' : 'carga en kg'}
            value={cell.load}
            onType={v => set({ load: num(v) })}
            onStep={d => set({ load: bumpNum(cell.load, d, pct ? 1 : 2.5, 0, 1000) })}
          />
        )}
        <StepField
          label={effort === 'rpe' ? 'RPE' : 'RIR'}
          value={cell.effortValue}
          onType={v => set({ effortValue: num(v) })}
          onStep={d => set({ effortValue: bumpNum(cell.effortValue, d, 1, 0, 10) })}
        />
      </div>
      <div className="cyt__effort">
        <SegmentedControl
          size="sm"
          ariaLabel="RIR o RPE"
          value={effort}
          onChange={v => set({ effort: v })}
          options={[{ value: 'rir', label: 'RIR' }, { value: 'rpe', label: 'RPE' }]}
        />
      </div>
      <div className="cyt__editor-actions">
        <button type="button" className="cyt__link" onClick={onFillNext} title="Copia esta casilla en las sesiones siguientes de la semana y en las semanas siguientes">Copiar a las siguientes</button>
        {manual && <button type="button" className="cyt__link" onClick={onFollow}>Volver a la regla</button>}
        <button type="button" className="cyt__link cyt__link--danger" onClick={onClear}>Vaciar</button>
        <button type="button" className="cyt__done" onClick={() => { onClose(); anchor?.focus(); }}>Listo</button>
      </div>
    </div>
  );
}

const fmtTon = (n) => `${Math.round(n).toLocaleString('es-ES')} kg`;

/* Cabecera de una semana: series totales y tonelaje. */
function WeekVolume({ cycle, week, marks }) {
  const v = weekVolume(cycle, week, marks);
  if (v.sets === 0) return null;
  let ton;
  if (v.needsClient) ton = 'tonelaje: elige un cliente';
  else ton = fmtTon(v.tonnage || 0);
  return (
    <span className="cyt__vol" title={v.unknown > 0 ? 'Algunos ejercicios no tienen kg (falta la Marca o las reps) y no suman al tonelaje. Por RIR se estima con el 1RM.' : 'Series totales y tonelaje (series × reps × kg). Por RIR se estima con el 1RM.'}>
      {v.sets} series · {ton}{v.unknown > 0 && !v.needsClient ? '*' : ''}
    </span>
  );
}

/* Tabla del ciclo: filas = ejercicios, columnas = apariciones (S1-A, S1-B,
   S2-A…) agrupadas por semana. Primera columna y cabecera fijas al hacer
   scroll; todas las casillas del mismo ancho.
   - editable: se editan casillas, tipo de carga y filas; si no, solo se ve.
   - markMap + client: vista previa de un cliente: cada casilla enseña sus kg
     reales (los % del 1RM se calculan con sus Marcas).
   - volumeMarks: Marcas del cliente elegido, para el tonelaje de cada semana. */
export default function CycleTable({ cycle, exerciseById, editable = false, onChange, onRuleRemove, onRuleMove, onPreviewExercise, markMap = null, client = null, volumeMarks = null }) {
  const [editing, setEditing] = useState(null); // { rowId, key, el }
  const occs = occurrences(cycle);
  const weeks = Array.from({ length: cycle.weeks }, (_, i) => i + 1);
  const closeEditor = useCallback(() => setEditing(null), []);

  const updateRow = (rowId, fn) => onChange(recomputeCycle({ ...cycle, rows: cycle.rows.map(r => (r.id === rowId ? fn(r) : r)) }));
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
              <th key={w} colSpan={cycle.perWeek} scope="colgroup" className="cyt__week">
                <span className="cyt__week-name">Semana {w}</span>
                <WeekVolume cycle={cycle} week={w} marks={volumeMarks} />
              </th>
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
            const hasRules = Array.isArray(row.rules) && row.rules.length > 0;
            return (
              <tr key={row.id}>
                <th scope="row" className="cyt__ex">
                  <div className="cyt__ex-main">
                    {ex && (onPreviewExercise ? (
                      <button type="button" className="cyt__thumb-btn" onClick={() => onPreviewExercise(ex)} aria-label={`Ver ${name}`} title="Ver el ejercicio">
                        <ExerciseThumb image={ex.image} videoUrl={ex.videoUrl} className="cyt__thumb" />
                      </button>
                    ) : <ExerciseThumb image={ex.image} videoUrl={ex.videoUrl} className="cyt__thumb" />)}
                    <span className="cyt__ex-name">{name}</span>
                  </div>
                  {editable ? (
                    <div className="cyt__ex-line">
                      <FilterSelect
                        size="sm"
                        className="fsel--field cyt__load-type"
                        ariaLabel={`Tipo de carga de ${name}`}
                        clearable={false}
                        value={row.loadType}
                        options={LOAD_TYPES}
                        onChange={v => updateRow(row.id, r => ({ ...r, loadType: v }))}
                      />
                      <span className="cyt__ex-tools">
                        <button type="button" className="cyt__icon" onClick={() => moveRow(i, -1)} disabled={i === 0} aria-label={`Subir ${name}`}><ChevronUp size={14} strokeWidth={2} aria-hidden="true" /></button>
                        <button type="button" className="cyt__icon" onClick={() => moveRow(i, 1)} disabled={i === cycle.rows.length - 1} aria-label={`Bajar ${name}`}><ChevronDown size={14} strokeWidth={2} aria-hidden="true" /></button>
                        <button type="button" className="cyt__icon cyt__icon--danger" onClick={() => onChange({ ...cycle, rows: cycle.rows.filter(r => r.id !== row.id) })} aria-label={`Quitar ${name}`} title="Quitar del ciclo"><Trash2 size={14} strokeWidth={2} aria-hidden="true" /></button>
                      </span>
                    </div>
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
                  {hasRules && (
                    <ul className="cyt__chips" aria-label={`Reglas de ${name}`}>
                      {row.rules.map((rule, ri) => (
                        <li key={rule.id} className="cyt__chip">
                          {editable && ri > 0 && <button type="button" className="cyt__chip-btn" onClick={() => onRuleMove?.(row.id, rule.id, -1)} aria-label="Aplicar antes" title="Aplicar antes"><ChevronLeft size={11} strokeWidth={2.25} aria-hidden="true" /></button>}
                          <span className="cyt__chip-text">{ruleText(rule, cycle.perWeek)}</span>
                          {editable && ri < row.rules.length - 1 && <button type="button" className="cyt__chip-btn" onClick={() => onRuleMove?.(row.id, rule.id, 1)} aria-label="Aplicar después" title="Aplicar después"><ChevronRight size={11} strokeWidth={2.25} aria-hidden="true" /></button>}
                          {editable && <button type="button" className="cyt__chip-btn" onClick={() => onRuleRemove?.(row.id, rule.id)} aria-label={`Quitar regla ${ruleText(rule, cycle.perWeek)}`} title="Quitar regla"><X size={11} strokeWidth={2.25} aria-hidden="true" /></button>}
                        </li>
                      ))}
                    </ul>
                  )}
                </th>
                {occs.map(o => {
                  const cell = row.cells[o.key];
                  const text = markMap ? resolvedCellText(row, cell, oneRm) : cellText(row, cell);
                  const [main, ...rest] = text.split(' · ');
                  const isManual = !!row.manual?.[o.key] && o.week > 1;
                  const fromRule = hasRules && !row.manual?.[o.key] && o.week > 1 && !!cell;
                  return (
                    <td key={o.key} className={`cyt__cell-td ${o.session === 0 ? 'cyt__occ--first' : ''}`}>
                      {editable ? (
                        <button
                          type="button"
                          className={`cyt__cell ${text ? '' : 'cyt__cell--empty'}`}
                          onClick={(e) => setEditing({ rowId: row.id, key: o.key, el: e.currentTarget })}
                          aria-label={`${name}, ${o.label}: ${text || 'vacío'}${isManual ? ' (manual)' : ''}`}
                          title={`${text || 'Añadir'}${isManual ? ' · manual: no sigue las reglas' : fromRule ? ' · sale de las reglas' : ''}`}
                        >
                          {text ? (
                            <>
                              <span className="cyt__cell-main">{main}</span>
                              {rest.length > 0 && <span className="cyt__cell-sub">{rest.join(' · ')}</span>}
                            </>
                          ) : <Plus size={14} strokeWidth={2} aria-hidden="true" />}
                          {fromRule && <span className="cyt__dot" aria-hidden="true" />}
                          {isManual && hasRules && <span className="cyt__dot cyt__dot--manual" aria-hidden="true" />}
                        </button>
                      ) : (
                        <span className="cyt__cell cyt__cell--static" title={text}>
                          <span className="cyt__cell-main">{main}</span>
                          {rest.length > 0 && <span className="cyt__cell-sub">{rest.join(' · ')}</span>}
                        </span>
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
          manual={!!editingRow.manual?.[editing.key] && editingOcc?.week > 1}
          label={`${ex_name(exerciseById, editingRow)} · ${editingOcc?.label || ''}`}
          onChange={cell => onChange(setCellValue(cycle, editingRow.id, editing.key, cell))}
          onFillNext={() => onChange(copyToFollowing(cycle, editingRow.id, editing.key))}
          onClear={() => onChange(clearCell(cycle, editingRow.id, editing.key))}
          onFollow={() => onChange(followRules(cycle, editingRow.id, editing.key))}
          onClose={closeEditor}
        />
      )}
    </div>
  );
}

const ex_name = (exerciseById, row) => exerciseById.get(String(row.exerciseId))?.name || 'Ejercicio';

/* Aviso "N ejercicios sin Marca" de la vista previa de un cliente, con
   enlace a su ficha (tarjeta Seguimiento). */
export function MissingMarksNotice({ count, client }) {
  if (!client || count === 0) return null;
  return (
    <p className="cyt__missing" role="status">
      <AlertTriangle size={14} strokeWidth={2} aria-hidden="true" />
      <strong>{count}</strong> ejercicio{count === 1 ? '' : 's'} sin Marca
      <Link to={`/coach/clients?cliente=${client.id}`}>Ir a la ficha de {client.firstName}</Link>
    </p>
  );
}

export { cellKey };
