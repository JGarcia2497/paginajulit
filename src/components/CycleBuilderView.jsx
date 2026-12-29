import { useState, useEffect, useMemo, useRef } from 'react';
import { X, Save } from 'lucide-react';
import { storage, KEYS, generateUUID } from '../services/storage';
import { toast } from '../utils/toast';
import PageHeader from './ui/PageHeader';
import FilterSelect from './ui/FilterSelect';
import SegmentedControl from './ui/SegmentedControl';
import TagSelector from './builder/TagSelector';
import PanelResizer from './builder/PanelResizer';
import ExercisePanel from './builder/ExercisePanel';
import ExercisePreviewModal from './builder/ExercisePreviewModal';
import ExerciseFormModal from './ExerciseFormModal';
import ExerciseCategoryManager from './ExerciseCategoryManager';
import CycleTable, { MissingMarksNotice } from './cycles/CycleTable';
import CycleRules from './cycles/CycleRules';
import CycleSyncModal from './cycles/CycleSyncModal';
import { useUnsavedChangesGuard } from '../utils/unsavedChanges';
import { useStoredState } from '../hooks/useStoredState';
import { loadGroupCatalog } from '../utils/clientGroups';
import { sortByName } from '../utils/exerciseCatalog';
import { normalizeCycle, recomputeCycle, addRule, removeRule, moveRule, pruneCells, sameContent, rowsMissingMark, totalOccurrences, MAX_WEEKS, MAX_PER_WEEK, MAX_ROWS } from '../utils/cycles';
import './builder/Builder.css';
import './cycles/CycleBuilder.css';

const LIB_MIN = 260;
const LIB_MAX = 520;

const fullName = (c) => `${c.firstName || ''} ${c.lastName || ''}`.trim();

/* Editor de un ciclo (Entrenamientos › Ciclos). Mismo esqueleto que el
   constructor de sesiones: panel de ejercicios a la izquierda y, a la
   derecha, los datos del ciclo, el generador de reglas y la tabla
   ejercicios × apariciones. "Vista previa" enseña la tabla con los colores
   de la web y, eligiendo un cliente, con sus kg reales. */
export default function CycleBuilderView({ editingCycle = null, onClose, onSave }) {
  const [cycle, setCycle] = useState(() => normalizeCycle(editingCycle));
  const [initial, setInitial] = useState(() => JSON.stringify(normalizeCycle(editingCycle)));
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState('edit'); // edit | preview
  const [undoStack, setUndoStack] = useState([]);

  // Biblioteca de ejercicios (panel izquierdo)
  const [exercises, setExercises] = useState([]);
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const [libraryState, setLibraryState] = useState('loading');
  const [previewEx, setPreviewEx] = useState(null);
  const [showFormModal, setShowFormModal] = useState(false);
  const [showCatalogModal, setShowCatalogModal] = useState(false);
  const gridRef = useRef(null);
  const [libWidthStored, setLibWidth] = useStoredState('julit.constructor.anchoEjercicios', 300);
  const libWidth = Math.min(LIB_MAX, Math.max(LIB_MIN, Number(libWidthStored) || 300));

  // Etiquetas, clientes y vista previa por cliente
  const [groupCatalog, setGroupCatalog] = useState({ groups: [], subgroups: [] });
  const [clients, setClients] = useState([]);
  const [previewClientId, setPreviewClientId] = useState(null);
  const [previewMarks, setPreviewMarks] = useState(null); // Map | null

  // Aviso de ciclo ya asignado tras guardar
  const [sync, setSync] = useState(null); // { saved, assignments }

  const isDirty = JSON.stringify(cycle) !== initial;
  const confirmLeave = useUnsavedChangesGuard(isDirty, 'Tienes cambios sin guardar en este ciclo. ¿Salir y descartarlos?');
  const handleExit = () => { if (confirmLeave()) onClose(); };

  async function loadLibrary() {
    try {
      const [dbExs, dbCats, dbSubs] = await Promise.all([
        storage.getExercises(),
        storage.getEntities(KEYS.EX_CATEGORIES),
        storage.getEntities(KEYS.EX_SUBCATEGORIES)
      ]);
      setExercises(dbExs);
      setCategories(sortByName(dbCats));
      setSubcategories(sortByName(dbSubs));
      setLibraryState('ready');
    } catch (err) {
      console.error('Error cargando la biblioteca', err);
      setLibraryState('error');
    }
  }

  useEffect(() => {
    loadLibrary();
    loadGroupCatalog().then(setGroupCatalog).catch(err => console.error('Error cargando grupos', err));
    storage.getClients().then(setClients).catch(err => console.error('Error cargando clientes', err));
  }, []);

  // Marcas del cliente elegido en la vista previa
  useEffect(() => {
    if (!previewClientId) { setPreviewMarks(null); return undefined; }
    let alive = true;
    storage.getClientMarkData(previewClientId)
      .then(d => { if (alive) setPreviewMarks(d.map); })
      .catch(() => { if (alive) { setPreviewMarks(new Map()); toast.error('No se pudieron leer las Marcas del cliente.'); } });
    return () => { alive = false; };
  }, [previewClientId]);

  const exerciseById = useMemo(() => new Map(exercises.map(e => [String(e.id), e])), [exercises]);
  const previewClient = clients.find(c => String(c.id) === String(previewClientId)) || null;
  const clientOptions = useMemo(() =>
    [...clients].sort((a, b) => fullName(a).localeCompare(fullName(b), 'es')).map(c => ({ value: String(c.id), label: fullName(c) })),
  [clients]);
  const missingCount = previewClient && previewMarks ? rowsMissingMark(cycle, previewMarks).length : 0;

  const update = (patch) => setCycle(c => ({ ...c, ...patch }));
  const setStructure = (field, raw, max) => {
    const n = Math.min(max, Math.max(1, Math.round(Number(raw)) || 1));
    // Al añadir semanas o sesiones, las casillas nuevas siguen las reglas del ejercicio.
    setCycle(c => recomputeCycle(pruneCells({ ...c, [field]: n })));
  };

  const addExercise = (ex) => {
    if (cycle.rows.length >= MAX_ROWS) { toast.error(`Un ciclo admite hasta ${MAX_ROWS} ejercicios.`); return; }
    setCycle(c => ({ ...c, rows: [...c.rows, { id: generateUUID(), exerciseId: String(ex.id), loadType: 'kg', cells: {} }] }));
  };

  // Reglas: se guarda el estado anterior de las filas para poder deshacer.
  const pushUndo = () => setUndoStack(st => [...st.slice(-19), cycle.rows]);
  const handleAddRule = (rule, rowId) => {
    const { cycle: next, applied } = addRule(cycle, rule, rowId);
    if (applied === 0) { toast.error('Esa regla no se puede aplicar a los ejercicios elegidos (el tipo de carga no coincide).'); return; }
    pushUndo();
    setCycle(next);
  };
  const handleRemoveRule = (rowId, ruleId) => { pushUndo(); setCycle(removeRule(cycle, rowId, ruleId)); };
  const handleMoveRule = (rowId, ruleId, dir) => { pushUndo(); setCycle(moveRule(cycle, rowId, ruleId, dir)); };
  const undoRule = () => {
    setUndoStack(st => {
      if (st.length === 0) return st;
      const prev = st[st.length - 1];
      setCycle(c => ({ ...c, rows: prev }));
      return st.slice(0, -1);
    });
  };

  async function handleSave() {
    if (!cycle.name.trim()) { setFormError('Ponle un nombre al ciclo.'); return; }
    if (cycle.rows.length === 0) { setFormError('Añade al menos un ejercicio al ciclo.'); return; }
    setSaving(true);
    try {
      const saved = await storage.saveCycle({ ...cycle, name: cycle.name.trim() });
      const wasAssigned = editingCycle?.id ? await storage.getCycleAssignments(saved.id) : [];
      const changed = editingCycle ? !sameContent(normalizeCycle(editingCycle), saved) : false;
      setInitial(JSON.stringify(normalizeCycle(saved)));
      setCycle(normalizeCycle(saved));
      toast.success('Ciclo guardado');
      onSave?.();
      if (wasAssigned.length > 0 && changed) setSync({ saved, assignments: wasAssigned });
      else onClose();
    } catch (err) {
      setFormError(err.message || 'No se pudo guardar el ciclo.');
    } finally {
      setSaving(false);
    }
  }

  const totalExercises = cycle.rows.length;

  return (
    <div className="wb__container bld cyb">
      <PageHeader
        className="ph--bar"
        title={editingCycle ? 'Editar ciclo' : 'Nuevo ciclo'}
        subtitle={`${totalExercises} ejercicio${totalExercises === 1 ? '' : 's'} · ${cycle.weeks} semana${cycle.weeks === 1 ? '' : 's'} × ${cycle.perWeek} · ${totalOccurrences(cycle)} apariciones`}
        actions={
          <>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={handleExit} title="Salir del editor">
              <X size={16} strokeWidth={2} aria-hidden="true" />
              <span className="ph__btn-label">Salir del editor</span>
            </button>
            <button type="button" className="ph__btn" onClick={handleSave} disabled={saving}>
              <Save size={16} strokeWidth={2} aria-hidden="true" />
              {saving ? 'Guardando…' : 'Guardar ciclo'}
            </button>
          </>
        }
      />

      <div className="bld__grid" ref={gridRef} style={{ '--lib-w': `${libWidth}px` }}>
        <ExercisePanel
          exercises={exercises}
          categories={categories}
          subcategories={subcategories}
          state={libraryState}
          onReload={loadLibrary}
          onAdd={addExercise}
          onPreview={setPreviewEx}
          onCreate={() => setShowFormModal(true)}
          onManageCategories={() => setShowCatalogModal(true)}
          onlyKind="strength"
          addTitle="Añadir al ciclo"
          addLabel={ex => `Añadir ${ex.name} al ciclo`}
        />

        <PanelResizer value={libWidth} min={LIB_MIN} max={LIB_MAX} onChange={setLibWidth} containerRef={gridRef} label="Ancho del panel de ejercicios" />

        <div className="bld__main">
          <section className="bld__card cyb__meta" aria-label="Datos del ciclo">
            <div className="bld__field cyb__name">
              <label className="bld__label" htmlFor="cy-name">Nombre del ciclo *</label>
              <input id="cy-name" type="text" className="bld__input bld__input--name" placeholder="ej. Fuerza máxima · 4 semanas" value={cycle.name} onChange={e => { update({ name: e.target.value }); setFormError(''); }} />
            </div>
            <div className="bld__field cyb__objective">
              <label className="bld__label" htmlFor="cy-objective">Objetivo</label>
              <input id="cy-objective" type="text" className="bld__input" placeholder="ej. Subir el 1RM de sentadilla" value={cycle.objective} onChange={e => update({ objective: e.target.value })} />
            </div>
            <div className="bld__field cyb__num">
              <label className="bld__label" htmlFor="cy-weeks">Semanas</label>
              <input id="cy-weeks" type="number" min="1" max={MAX_WEEKS} className="bld__input" value={cycle.weeks} onChange={e => setStructure('weeks', e.target.value, MAX_WEEKS)} />
            </div>
            <div className="bld__field cyb__num">
              <label className="bld__label" htmlFor="cy-per-week">Sesiones por semana</label>
              <input id="cy-per-week" type="number" min="1" max={MAX_PER_WEEK} className="bld__input" value={cycle.perWeek} onChange={e => setStructure('perWeek', e.target.value, MAX_PER_WEEK)} />
            </div>
            <div className="bld__field cyb__desc">
              <label className="bld__label" htmlFor="cy-desc">Descripción</label>
              <textarea id="cy-desc" className="bld__input bld__textarea" rows={1} placeholder="De qué va el ciclo. Es lo que sale en la lista de ciclos." value={cycle.description} onChange={e => update({ description: e.target.value })} />
            </div>
            <TagSelector
              groups={groupCatalog.groups}
              subgroups={groupCatalog.subgroups}
              clients={clients}
              value={cycle.tags}
              onChange={tags => update({ tags })}
            />
            <label className="cyb__track" title="Los ejercicios del ciclo se marcan para llevar kg, reps y RIR por serie (se usará en la gráfica de progreso)">
              <input type="checkbox" checked={cycle.trackLoads} onChange={e => update({ trackLoads: e.target.checked })} />
              Seguimiento de cargas
            </label>
          </section>

          {formError && <p className="bld__error" role="alert">{formError}</p>}

          <div className="cyb__bar">
            <SegmentedControl
              ariaLabel="Modo del ciclo"
              value={mode}
              onChange={setMode}
              options={[{ value: 'edit', label: 'Editar' }, { value: 'preview', label: 'Vista previa' }]}
            />
            <FilterSelect
              className="cyb__client"
              placeholder={mode === 'preview' ? 'Ver con los kg de un cliente' : 'Cliente para el tonelaje'}
              ariaLabel="Cliente de la vista previa"
              searchPlaceholder="Buscar cliente…"
              value={previewClientId}
              options={clientOptions}
              onChange={v => setPreviewClientId(v || null)}
            />
            {mode === 'preview' && <MissingMarksNotice count={missingCount} client={previewClient} />}
          </div>

          {mode === 'edit' && (
            <CycleRules cycle={cycle} exerciseById={exerciseById} onAdd={handleAddRule} onUndo={undoRule} canUndo={undoStack.length > 0} />
          )}

          <CycleTable
            cycle={cycle}
            exerciseById={exerciseById}
            editable={mode === 'edit'}
            onChange={setCycle}
            onRuleRemove={handleRemoveRule}
            onRuleMove={handleMoveRule}
            onPreviewExercise={setPreviewEx}
            volumeMarks={previewClient ? (previewMarks || new Map()) : null}
            markMap={mode === 'preview' && previewClient ? (previewMarks || new Map()) : null}
            client={mode === 'preview' ? previewClient : null}
          />
        </div>
      </div>

      {previewEx && <ExercisePreviewModal exercise={previewEx} onClose={() => setPreviewEx(null)} />}
      {showFormModal && <ExerciseFormModal editingEx={null} onClose={() => setShowFormModal(false)} onSave={loadLibrary} />}
      {showCatalogModal && <ExerciseCategoryManager onClose={() => setShowCatalogModal(false)} onRefresh={loadLibrary} />}
      {sync && (
        <CycleSyncModal
          cycle={sync.saved}
          assignments={sync.assignments}
          clients={clients}
          onClose={() => { setSync(null); onClose(); }}
        />
      )}
    </div>
  );
}
