import { useState, useEffect, useMemo, useRef } from 'react';
import { DndContext, DragOverlay, useSensor, useSensors, MeasuringStrategy } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { toast } from '../utils/toast';
import { X, Save, ChevronUp, ChevronDown, Copy, Trash2, Dumbbell, Plus, Search, Tags, GripVertical, Star } from 'lucide-react';
import PageHeader from './ui/PageHeader';
import { useUnsavedChangesGuard } from '../utils/unsavedChanges';
import { storage, KEYS, generateUUID } from '../services/storage';
import { getYouTubeThumbnail, getYouTubeEmbedUrl, isYouTubeShorts } from '../utils/youtubeHelpers';
import { getExerciseCategoryIds, getExerciseSubcategoryIds, getExerciseSubcategoryNames, sortByName } from '../utils/exerciseCatalog';
import ExerciseFormModal from './ExerciseFormModal';
import ExerciseCategoryManager from './ExerciseCategoryManager';
import { overlayCloseProps } from '../utils/overlayClose';
import { loadGroupCatalog, getTagIds } from '../utils/clientGroups';
import { BLOCK_TYPES, getBlockType, formatIntensity, blockToneVars, nextBlockName, autoNameNumber, SESSION_KINDS, sessionKind } from '../utils/blockTypes';
import {
  DOSE_UNITS, CARDIO_INTENSITY_TYPES, MIXED_FORMATS, isCardioEntry, normalizeIntervals, normalizeMixed,
  DEFAULT_INTERVALS, DEFAULT_MIXED, mixedUsesRounds, blockZoneSegments, stationKind, normalizeContinuous, continuousMainText, continuousTotalText, intervalTotalText, entryDoseText, entryIntensityText
} from '../utils/cardioZones';
import ZoneStrip from './ui/ZoneStrip';
import TagSelector from './builder/TagSelector';
import AddBlockMenu from './builder/AddBlockMenu';
import { FieldSafeMouseSensor, FieldSafeTouchSensor, MOUSE_OPTIONS, TOUCH_OPTIONS, builderCollision, SortableBox, DropList, LibraryDraggable } from './builder/dnd';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useStoredState } from '../hooks/useStoredState';
import { useExerciseFavorites } from '../hooks/useExerciseFavorites';
import PanelResizer from './builder/PanelResizer';
import FilterSelect from './ui/FilterSelect';
import { categoryColor } from '../utils/categoryColors';
import { buildCategoryFilterOptions } from '../utils/categoryFilterOptions';
import SegmentedControl from './ui/SegmentedControl';
import FormatHelp from './ui/FormatHelp';
import { KIND_FILTER_OPTIONS, matchesKindFilter, isCardioExercise, cardioMetricsText, cardioMetricsOf } from '../utils/exerciseTypes';
import './builder/Builder.css';

function stripAccents(str) {
  if (!str) return '';
  return str.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// Miniatura del ejercicio (en su fila del bloque y en la biblioteca): con
// solo texto, distinguir ejercicios parecidos (p. ej. "Sentadilla" y
// "Sentadilla Goblet") obligaba a leer el nombre entero.
// Línea bajo el nombre en el panel de ejercicios: barrita del color de la
// categoría principal, la categoría en negrita y las subcategorías en gris.
function LibCategoryLine({ ex, categories, subcategories }) {
  const cats = getExerciseCategoryIds(ex)
    .map(id => categories.find(c => String(c.id) === id))
    .filter(Boolean);
  const allSubs = getExerciseSubcategoryNames(ex, subcategories);
  // En los de cardio, la parte gris dice qué se puede prescribir.
  const subs = isCardioExercise(ex) ? [cardioMetricsText(ex)] : allSubs;
  if (cats.length === 0 && subs.length === 0) {
    return <span className="bld__lib-detail">Sin categoría</span>;
  }
  return (
    <span className="bld__lib-detail" title={[...cats.map(c => c.name), ...allSubs, isCardioExercise(ex) ? `Cardio: ${cardioMetricsText(ex).toLowerCase()}` : ''].filter(Boolean).join(' · ')}>
      {cats[0] && <span className="bld__lib-cat-bar" style={{ background: categoryColor(cats[0].id, categories) }} aria-hidden="true" />}
      {cats.length > 0 && <strong className="bld__lib-cat">{cats.map(c => c.name).join(' · ')}</strong>}
      {subs.length > 0 && <span className="bld__lib-subs">{(cats.length ? ' · ' : '') + subs.join(' · ')}</span>}
    </span>
  );
}

function ExerciseThumb({ image, videoUrl, className = 'bld__thumb' }) {
  const [imgError, setImgError] = useState(false);
  const src = (!imgError && image) ? image : (!imgError ? getYouTubeThumbnail(videoUrl) : null);

  if (!src) {
    return (
      <span className={`${className} bld__thumb--empty`} aria-hidden="true">
        <Dumbbell size={16} strokeWidth={1.75} />
      </span>
    );
  }
  return <img src={src} alt="" className={className} loading="lazy" onError={() => setImgError(true)} />;
}

// Las rutinas antiguas guardaban por separado el tempo y las notas del
// entrenador. Ahora hay un único texto de instrucciones, que es lo que lee el
// cliente, así que al abrirlas se juntan en vez de perderse.
function migrarInstrucciones(ex) {
  if (ex.instructions !== undefined && ex.instructions !== null) return ex.instructions;
  return [ex.tempo ? `Tempo ${ex.tempo}` : '', ex.notes || '']
    .filter(Boolean)
    .join('. ');
}

// "Descripción" sustituye a "Objetivo". Si alguna sesión antigua guardó el
// objetivo en otro campo (objective, goal, objectives), se añade a la
// descripción para no perderlo, salvo que ya esté incluido.
function migrarDescripcion(w) {
  let text = (w?.description || '').trim();
  [w?.objective, w?.goal, w?.objectives].forEach(extra => {
    const t = typeof extra === 'string' ? extra.trim() : '';
    if (t && !text.includes(t)) text = text ? `${text}\n\n${t}` : t;
  });
  return text;
}

const numOrNull = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

function normalizarEjercicio(e, i) {
  const base = {
    id: e.id || generateUUID(),
    exerciseId: e.exerciseId,
    order: e.order || i + 1,
    plannedReps: e.plannedReps ?? '10',
    loadValue: e.loadValue ?? null,
    restSeconds: e.restSeconds ?? 90,
    // Objetivo de intensidad: RPE o RIR y su valor (lo ve el deportista).
    intensityType: e.intensityType === 'rpe' || e.intensityType === 'rir' ? e.intensityType : '',
    intensityValue: e.intensityValue === '' || e.intensityValue === undefined ? null : e.intensityValue,
    instructions: migrarInstrucciones(e)
  };
  // Ejercicio de cardio (fase 8): duración o distancia, intensidad (zona,
  // % FC máx, ritmo, vatios o RPE) y cadencia. Los de fuerza no llevan
  // estos campos, así las sesiones de antes no cambian.
  if (e.kind !== 'cardio') return base;
  return {
    ...base,
    kind: 'cardio',
    doseUnit: DOSE_UNITS.some(u => u.id === e.doseUnit) ? e.doseUnit : 'min',
    doseValue: numOrNull(e.doseValue),
    cardioIntensityType: CARDIO_INTENSITY_TYPES.some(t => t.id === e.cardioIntensityType) ? e.cardioIntensityType : '',
    cardioIntensityValue: e.cardioIntensityValue === '' || e.cardioIntensityValue === undefined ? null : e.cardioIntensityValue,
    cadence: numOrNull(e.cadence)
  };
}

// Entrada nueva de un ejercicio de la biblioteca en un bloque.
function entradaNueva(exercise, id) {
  if (isCardioExercise(exercise)) {
    const m = cardioMetricsOf(exercise);
    return normalizarEjercicio({
      id, exerciseId: exercise.id, kind: 'cardio', plannedReps: '', restSeconds: 0, instructions: '',
      doseUnit: m.includes('time') || !m.includes('distance') ? 'min' : 'm',
      doseValue: null, cardioIntensityType: 'zone', cardioIntensityValue: null, cadence: null
    }, 0);
  }
  return normalizarEjercicio({ id, exerciseId: exercise?.id, plannedReps: '10', restSeconds: 90, instructions: '' }, 0);
}

// Cardio continuo: si la sesión es antigua y el "Trabajo" no está en el
// bloque, se toma de su primer ejercicio de cardio.
function continuousConMigracion(b) {
  const c = normalizeContinuous(b.continuous);
  if (c.workValue !== null && c.workValue > 0) return c;
  const first = (b.exercises || []).find(e => isCardioEntry(e) && Number(e.doseValue) > 0);
  if (!first) return c;
  return { ...c, workUnit: first.doseUnit || c.workUnit, workValue: Number(first.doseValue), workIntensityType: first.cardioIntensityType || '', workIntensityValue: first.cardioIntensityValue ?? null };
}

function normalizarBloque(b) {
  return {
    id: b.id || generateUUID(),
    type: b.type && getBlockType(b.type).id === b.type ? b.type : 'free',
    name: b.name || 'Bloque',
    description: b.description || '',
    order: b.order || 1,
    rounds: Number(b.rounds) || 1,
    exercises: (b.exercises || []).map(normalizarEjercicio),
    // Estructura de los bloques de cardio (solo en su tipo)
    ...(b.type === 'intervals' ? { intervals: normalizeIntervals(b.intervals) } : {}),
    ...(b.type === 'cardio_continuous' ? { continuous: continuousConMigracion(b) } : {}),
    ...(b.type === 'mixed' ? { mixed: normalizeMixed(b.mixed) } : {})
  };
}

function bloqueNuevo(type, blocks = []) {
  return {
    id: generateUUID(),
    type: type.id,
    // Nombre automático: "Prep 1", "Bloque 2"... (el siguiente libre)
    name: nextBlockName(blocks, type.id),
    description: '',
    order: 1,
    rounds: type.defaultRounds,
    exercises: [],
    ...(type.id === 'intervals' ? { intervals: { ...DEFAULT_INTERVALS } } : {}),
    ...(type.id === 'cardio_continuous' ? { continuous: { ...normalizeContinuous(null), workIntensityType: 'zone' } } : {}),
    ...(type.id === 'mixed' ? { mixed: { ...DEFAULT_MIXED } } : {})
  };
}

// Límites del ancho del panel de ejercicios (px)
const LIB_MIN = 260;
const LIB_MAX = 520;

const renumerar = (blocks) => blocks.map((b, i) => ({ ...b, order: i + 1 }));

/* Tarjeta compacta que sigue al puntero mientras se arrastra. */
function DragPreview({ info, blocks, exerciseById }) {
  if (info.type === 'block') {
    const block = blocks.find(b => b.id === info.blockId);
    if (!block) return null;
    const type = getBlockType(block.type);
    return (
      <div className="bld__overlay bld__overlay--block" style={blockToneVars(block.type)}>
        <span className="block-bar" aria-hidden="true" />
        <strong className="bld__overlay-name">{block.name || type.label}</strong>
        <span className="bld__overlay-meta">{block.exercises.length} ejercicio{block.exercises.length === 1 ? '' : 's'}</span>
      </div>
    );
  }
  let exerciseId = info.exerciseId;
  let target = '';
  if (info.type === 'exercise') {
    const ex = blocks.flatMap(b => b.exercises).find(e => e.id === info.exId);
    exerciseId = ex?.exerciseId;
    target = isCardioEntry(ex) ? [entryDoseText(ex), entryIntensityText(ex)].filter(Boolean).join(' · ') : formatIntensity(ex || {});
  }
  const original = exerciseById.get(String(exerciseId));
  return (
    <div className="bld__overlay">
      <ExerciseThumb image={original?.image} videoUrl={original?.videoUrl} />
      <strong>{original?.name || 'Ejercicio'}</strong>
      {target && <span className="bld__overlay-meta">{target}</span>}
    </div>
  );
}

/* ── Campos de cardio (fase 8) ──
   Misma altura (30 px) que los de fuerza, para que una fila de cardio y una
   de fuerza se vean iguales. */
function DoseField({ unit, value, onUnit, onValue, label = 'Duración o distancia', units = DOSE_UNITS }) {
  return (
    <div className="bld__f bld__f--dose" role="group" aria-label={label}>
      <div className="bld__pair">
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          placeholder="—"
          value={value ?? ''}
          onChange={e => onValue(e.target.value === '' ? null : Number(e.target.value))}
          aria-label={`${label}: cantidad`}
        />
        <select value={unit} onChange={e => onUnit(e.target.value)} aria-label={`${label}: unidad`}>
          {units.map(u => <option key={u.id} value={u.id}>{u.label}</option>)}
        </select>
      </div>
    </div>
  );
}

function CardioIntensityField({ type, value, onType, onValue, label = 'Intensidad' }) {
  const t = CARDIO_INTENSITY_TYPES.find(x => x.id === type);
  return (
    <div className="bld__f bld__f--cint" role="group" aria-label={label}>
      <div className="bld__pair">
        <select
          value={type || ''}
          onChange={e => { onType(e.target.value); if (!e.target.value) onValue(null); }}
          aria-label={`${label}: tipo`}
        >
          <option value="">—</option>
          {CARDIO_INTENSITY_TYPES.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
        <input
          type={type === 'pace' ? 'text' : 'number'}
          inputMode={type === 'pace' ? 'text' : 'decimal'}
          step="any"
          placeholder={t?.placeholder || ''}
          value={value ?? ''}
          disabled={!type}
          onChange={e => {
            const v = e.target.value;
            onValue(v === '' ? null : type === 'pace' ? v : Number(v));
          }}
          aria-label={t ? `${label}: ${t.label}` : 'Elige el tipo de intensidad primero'}
        />
      </div>
    </div>
  );
}

/* Estructura de un bloque de intervalos: calentamiento, trabajo y
   recuperación (con su intensidad), vuelta a la calma y total estimado. Las
   series van en la cabecera del bloque. */
function IntervalsEditor({ block, onChange }) {
  const c = normalizeIntervals(block.intervals);
  const total = intervalTotalText(block);
  return (
    <div className="bld__cardio" role="group" aria-label={`Estructura de ${block.name || 'los intervalos'}`}>
      <label className="bld__cf">
        <span>Calentamiento</span>
        <span className="bld__unit-input">
          <input type="number" min="0" inputMode="decimal" placeholder="—" value={c.warmupMin ?? ''} onChange={e => onChange('warmupMin', e.target.value === '' ? null : Number(e.target.value))} />
          <em>min</em>
        </span>
      </label>
      <div className="bld__cf">
        <span>Trabajo</span>
        <span className="bld__cf-row">
          <DoseField label="Trabajo" unit={c.workUnit} value={c.workValue} onUnit={v => onChange('workUnit', v)} onValue={v => onChange('workValue', v)} />
          <CardioIntensityField label="Intensidad del trabajo" type={c.workIntensityType} value={c.workIntensityValue} onType={v => onChange('workIntensityType', v)} onValue={v => onChange('workIntensityValue', v)} />
        </span>
      </div>
      <div className="bld__cf">
        <span>Recuperación</span>
        <span className="bld__cf-row">
          <DoseField label="Recuperación" unit={c.recUnit} value={c.recValue} onUnit={v => onChange('recUnit', v)} onValue={v => onChange('recValue', v)} />
          <CardioIntensityField label="Intensidad de la recuperación" type={c.recIntensityType} value={c.recIntensityValue} onType={v => onChange('recIntensityType', v)} onValue={v => onChange('recIntensityValue', v)} />
        </span>
      </div>
      <label className="bld__cf">
        <span>Vuelta a la calma</span>
        <span className="bld__unit-input">
          <input type="number" min="0" inputMode="decimal" placeholder="—" value={c.cooldownMin ?? ''} onChange={e => onChange('cooldownMin', e.target.value === '' ? null : Number(e.target.value))} />
          <em>min</em>
        </span>
      </label>
      <div className="bld__cf bld__cf--total" aria-live="polite">
        <span>Total</span>
        <strong>{total || '—'}</strong>
      </div>
    </div>
  );
}

/* Cardio continuo: calentamiento opcional antes de los ejercicios. */
function ContinuousEditor({ block, onChange }) {
  const c = normalizeContinuous(block.continuous);
  const set = (field) => (e) => onChange(field, e.target.value === '' ? null : Number(e.target.value));
  return (
    <div className="bld__cardio" role="group" aria-label={`Estructura de ${block.name || 'el cardio continuo'}`}>
      <label className="bld__cf">
        <span>Calentamiento</span>
        <span className="bld__unit-input">
          <input type="number" min="0" inputMode="decimal" placeholder="—" value={c.warmupMin ?? ''} onChange={set('warmupMin')} />
          <em>min</em>
        </span>
      </label>
      <div className="bld__cf">
        <span>Trabajo</span>
        <span className="bld__cf-row">
          <DoseField label="Trabajo" unit={c.workUnit} value={c.workValue} onUnit={v => onChange('workUnit', v)} onValue={v => onChange('workValue', v)} />
          <CardioIntensityField label="Intensidad del trabajo" type={c.workIntensityType} value={c.workIntensityValue} onType={v => onChange('workIntensityType', v)} onValue={v => onChange('workIntensityValue', v)} />
        </span>
      </div>
      <div className="bld__cf bld__cf--calc" aria-live="polite">
        <span>Parte principal</span>
        <strong>{continuousMainText(block) || '—'}</strong>
      </div>
      <label className="bld__cf">
        <span>Vuelta a la calma</span>
        <span className="bld__unit-input">
          <input type="number" min="0" inputMode="decimal" placeholder="—" value={c.cooldownMin ?? ''} onChange={set('cooldownMin')} />
          <em>min</em>
        </span>
      </label>
      <div className="bld__cf bld__cf--total" aria-live="polite">
        <span>Total</span>
        <strong>{continuousTotalText(block) || '—'}</strong>
      </div>
    </div>
  );
}

/* Formato del bloque mixto (Por rondas / Por tiempo / AMRAP / EMOM), su
   tiempo y el descanso entre rondas. Las rondas van en la cabecera. */
function MixedEditor({ block, onChange }) {
  const m = normalizeMixed(block.mixed);
  const usesRounds = mixedUsesRounds(m);
  return (
    <div className="bld__cardio" role="group" aria-label={`Formato de ${block.name || 'el bloque mixto'}`}>
      <label className="bld__cf">
        <span>Formato</span>
        <select className="bld__cf-select" value={m.format} onChange={e => onChange('format', e.target.value)}>
          {MIXED_FORMATS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      </label>
      {m.format !== 'rounds' && (
        <label className="bld__cf">
          <span>{m.format === 'time' ? 'Tiempo límite' : 'Duración'}</span>
          <span className="bld__unit-input">
            <input type="number" min="0" inputMode="decimal" placeholder="—" value={m.durationMin ?? ''} onChange={e => onChange('durationMin', e.target.value === '' ? null : Number(e.target.value))} />
            <em>min</em>
          </span>
        </label>
      )}
      {usesRounds && (
        <label className="bld__cf">
          <span>Descanso entre rondas</span>
          <span className="bld__unit-input">
            <input type="number" min="0" inputMode="numeric" placeholder="—" value={m.restSec ?? ''} onChange={e => onChange('restSec', e.target.value === '' ? null : Number(e.target.value))} />
            <em>s</em>
          </span>
        </label>
      )}
    </div>
  );
}

export default function WorkoutBuilderView({
  editingWorkout = null,
  onClose,
  onSave
}) {
  // Ejercicios y categorías de la biblioteca
  const [exercises, setExercises] = useState([]);
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const [libraryState, setLibraryState] = useState('loading'); // loading | ready | error

  // Filtros de la biblioteca (columna izquierda)
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [subcatFilter, setSubcatFilter] = useState('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  // Ancho del panel de ejercicios: ajustable con el tirador y recordado.
  const gridRef = useRef(null);
  const [libWidthStored, setLibWidth] = useStoredState('julit.constructor.anchoEjercicios', 300);
  const libWidth = Math.min(LIB_MAX, Math.max(LIB_MIN, Number(libWidthStored) || 300));

  // Modales embebidos
  const [showFormModal, setShowFormModal] = useState(false);
  const [previewEx, setPreviewEx] = useState(null);
  const [showCatalogModal, setShowCatalogModal] = useState(false);

  const [workoutForm, setWorkoutForm] = useState({
    name: '',
    description: '',
    estimatedDurationMinutes: 45,
    tags: { groupIds: [], subgroupIds: [], clientIds: [] },
    kindOverride: '',
    blocks: []
  });

  // Copia de la ficha tal como se cargó al abrir el constructor: si la ficha
  // actual es distinta, hay cambios sin guardar y se avisa antes de salir.
  const [initialSnapshot, setInitialSnapshot] = useState(null);
  const isDirty = initialSnapshot !== null && JSON.stringify(workoutForm) !== initialSnapshot;
  const confirmLeave = useUnsavedChangesGuard(
    isDirty,
    'Tienes cambios sin guardar en este entrenamiento. ¿Salir y descartarlos?'
  );
  const handleExit = () => {
    if (confirmLeave()) onClose();
  };

  // Bloque seleccionado: el último en el que se ha hecho clic o se está
  // editando. Ahí van los ejercicios del "+" y debajo de él los bloques nuevos.
  const [activeBlockId, setActiveBlockId] = useState('');
  // Arrastre en curso: { type: 'block' | 'exercise' | 'library', ... }
  const [dragInfo, setDragInfo] = useState(null);
  const [placeholderId, setPlaceholderId] = useState(null);
  const dragSnapshot = useRef(null);   // bloques antes de arrastrar (para cancelar)
  const placeholderRef = useRef(null); // id del hueco de un ejercicio traído de la librería
  const justMoved = useRef(false);     // evita rebotes al pasar de un bloque a otro
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const sensors = useSensors(
    useSensor(FieldSafeMouseSensor, MOUSE_OPTIONS),
    useSensor(FieldSafeTouchSensor, TOUCH_OPTIONS)
  );
  const [formError, setFormError] = useState('');
  const [expandedInstructions, setExpandedInstructions] = useState({});
  const blockRefs = useRef(new Map());
  const pendingFocus = useRef(null);

  // Grupos y clientes para las etiquetas
  const [groupCatalog, setGroupCatalog] = useState({ groups: [], subgroups: [] });
  const [tagClients, setTagClients] = useState([]);

  useEffect(() => {
    loadGroupCatalog().then(setGroupCatalog).catch(err => console.error('Error cargando grupos', err));
    storage.getClients().then(setTagClients).catch(err => console.error('Error cargando clientes', err));
  }, []);

  async function loadLibraryData() {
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
    loadLibraryData();

    if (editingWorkout) {
      const blocks = Array.isArray(editingWorkout.blocks)
        ? editingWorkout.blocks.map(normalizarBloque)
        : [];
      const loaded = {
        name: editingWorkout.name || '',
        description: migrarDescripcion(editingWorkout),
        estimatedDurationMinutes: editingWorkout.estimatedDurationMinutes || 45,
        tags: getTagIds(editingWorkout),
        kindOverride: editingWorkout.kindOverride || '',
        blocks
      };
      setWorkoutForm(loaded);
      setInitialSnapshot(JSON.stringify(loaded));
    } else {
      const empty = {
        name: '',
        description: '',
        estimatedDurationMinutes: 45,
        tags: { groupIds: [], subgroupIds: [], clientIds: [] },
        kindOverride: '',
        blocks: []
      };
      setWorkoutForm(empty);
      setInitialSnapshot(JSON.stringify(empty));
    }
    setActiveBlockId('');
  }, [editingWorkout]);

  // Tras añadir un bloque: llevarlo a la vista y poner el foco en su nombre.
  useEffect(() => {
    if (!pendingFocus.current) return;
    const el = blockRefs.current.get(pendingFocus.current);
    pendingFocus.current = null;
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    el.querySelector('.bld__block-name')?.focus({ preventScroll: true });
  }, [workoutForm.blocks]);

  // --- Bloques ---
  const handleAddBlock = (type) => {
    const nuevo = bloqueNuevo(type, workoutForm.blocks);
    setWorkoutForm(prev => {
      const idx = prev.blocks.findIndex(b => b.id === activeBlockId);
      const blocks = [...prev.blocks];
      blocks.splice(idx >= 0 ? idx + 1 : blocks.length, 0, { ...nuevo, name: nextBlockName(prev.blocks, type.id) });
      return { ...prev, blocks: renumerar(blocks) };
    });
    setActiveBlockId(nuevo.id);
    pendingFocus.current = nuevo.id;
  };

  // Cambiar el tipo de un bloque. Si conservaba su nombre automático
  // ("Prep 1"), pasa al siguiente libre del tipo nuevo ("Bloque 3"); si el
  // entrenador lo había renombrado, se respeta.
  const handleChangeBlockType = (blockId, typeId) => {
    const actual = workoutForm.blocks.find(b => b.id === blockId);
    if (['cardio_continuous', 'intervals'].includes(typeId) && actual?.exercises.some(e => !isCardioEntry(e))) {
      setFormError('Quita primero los ejercicios de fuerza: Cardio continuo e Intervalos solo admiten ejercicios de cardio.');
      return;
    }
    setFormError('');
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => {
        if (b.id !== blockId || b.type === typeId) return b;
        const keepName = autoNameNumber(b.name, b.type) === null;
        const next = { ...b, type: typeId, name: keepName ? b.name : nextBlockName(prev.blocks, typeId, b.id) };
        if (typeId === 'intervals' && !next.intervals) next.intervals = { ...DEFAULT_INTERVALS };
        if (typeId === 'mixed' && !next.mixed) next.mixed = { ...DEFAULT_MIXED };
        if (typeId === 'cardio_continuous' && !next.continuous) next.continuous = { ...normalizeContinuous(null), workIntensityType: 'zone' };
        return next;
      })
    }));
  };

  const handleUpdateBlockField = (blockId, field, value) => {
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => b.id === blockId ? { ...b, [field]: value } : b)
    }));
  };

  // Estructura de un bloque de cardio: key 'intervals' o 'mixed'.
  const handleUpdateBlockConfig = (blockId, key, field, value) => {
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => b.id === blockId ? { ...b, [key]: { ...(b[key] || {}), [field]: value } } : b)
    }));
  };

  const handleDeleteBlock = (blockId) => {
    setWorkoutForm(prev => ({ ...prev, blocks: renumerar(prev.blocks.filter(b => b.id !== blockId)) }));
    if (activeBlockId === blockId) setActiveBlockId('');
  };

  const handleDuplicateBlock = (block) => {
    const copia = {
      ...JSON.parse(JSON.stringify(block)),
      id: generateUUID(),
      // Copia de un bloque con nombre automático: el siguiente número libre.
      name: autoNameNumber(block.name, block.type) !== null
        ? nextBlockName(workoutForm.blocks, block.type)
        : `${block.name} (copia)`,
      exercises: block.exercises.map((ex, idx) => ({ ...ex, id: generateUUID(), order: idx + 1 }))
    };
    setWorkoutForm(prev => {
      const idx = prev.blocks.findIndex(b => b.id === block.id);
      const blocks = [...prev.blocks];
      blocks.splice(idx + 1, 0, copia);
      return { ...prev, blocks: renumerar(blocks) };
    });
    setActiveBlockId(copia.id);
  };

  const handleMoveBlock = (index, direction) => {
    setWorkoutForm(prev => {
      const blocks = [...prev.blocks];
      const target = index + direction;
      if (target < 0 || target >= blocks.length) return prev;
      [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
      return { ...prev, blocks: renumerar(blocks) };
    });
  };

  // --- Ejercicios del bloque ---
  // Cardio continuo e Intervalos solo admiten ejercicios de cardio.
  const SOLO_CARDIO = 'Cardio continuo e Intervalos solo admiten ejercicios de cardio.';
  const bloqueSoloCardio = (block) => ['continuous', 'intervals'].includes(getBlockType(block?.type).layout);
  const anadirEjercicio = (exercise, blockId) => {
    const destino = blockId || activeBlockId || workoutForm.blocks[workoutForm.blocks.length - 1]?.id;
    if (!destino) {
      setFormError('Añade un bloque antes de meter ejercicios.');
      return;
    }
    if (bloqueSoloCardio(workoutForm.blocks.find(b => b.id === destino)) && !isCardioExercise(exercise)) {
      setFormError(SOLO_CARDIO);
      return;
    }
    const nuevo = entradaNueva(exercise);

    setFormError('');
    setActiveBlockId(destino);
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => (
        b.id === destino
          ? { ...b, exercises: [...b.exercises, { ...nuevo, order: b.exercises.length + 1 }] }
          : b
      ))
    }));
  };

  // --- Arrastrar y soltar (ver builder/dnd.jsx) ---
  // Mientras se arrastra un ejercicio a otro bloque (o uno nuevo desde la
  // librería) se mueve de verdad en la lista, así el hueco aparece donde va
  // a caer. Si se cancela (Escape o soltar fuera), se vuelve a como estaba.
  const findBlockOf = (blocks, exId) => blocks.find(b => b.exercises.some(e => e.id === exId));

  const handleDragStart = ({ active }) => {
    const data = active.data.current || {};
    dragSnapshot.current = workoutForm.blocks;
    document.body.classList.add('bld-dragging');
    if (data.type === 'library') {
      const id = generateUUID();
      placeholderRef.current = id;
      setPlaceholderId(id);
    }
    setDragInfo(data);
  };

  const endDrag = () => {
    document.body.classList.remove('bld-dragging');
    placeholderRef.current = null;
    dragSnapshot.current = null;
    setPlaceholderId(null);
    setDragInfo(null);
  };

  const handleDragOver = ({ active, over }) => {
    const data = active.data.current || {};
    if (!over && data.type !== 'block' && dragSnapshot.current) {
      // Fuera de la columna de bloques: el hueco vuelve a su sitio original.
      const snap = dragSnapshot.current;
      setWorkoutForm(prev => (prev.blocks === snap ? prev : { ...prev, blocks: snap }));
      return;
    }
    if (!over || data.type === 'block' || justMoved.current) return;
    const overData = over.data.current || {};
    const targetBlockId = overData.blockId;
    if (!targetBlockId) return;

    const movingId = data.type === 'library' ? placeholderRef.current : data.exId;
    if (!movingId) return;
    // Un ejercicio que no es de cardio no entra en Cardio continuo ni Intervalos.
    const destBlock = workoutForm.blocks.find(b => b.id === targetBlockId);
    const fromBlock = findBlockOf(workoutForm.blocks, movingId);
    const movingIsCardio = data.type === 'library'
      ? isCardioExercise(exerciseById.get(String(data.exerciseId)))
      : isCardioEntry(fromBlock?.exercises.find(e => e.id === movingId));
    if (bloqueSoloCardio(destBlock) && fromBlock?.id !== targetBlockId && !movingIsCardio) {
      setFormError(SOLO_CARDIO);
      return;
    }
    const translated = active.rect.current.translated;
    const below = translated && over.rect ? translated.top > over.rect.top + over.rect.height / 2 : false;

    setWorkoutForm(prev => {
      const from = findBlockOf(prev.blocks, movingId);
      const target = prev.blocks.find(b => b.id === targetBlockId);
      if (!target) return prev;

      // Mismo bloque: si es un ejercicio del propio bloque, lo coloca dnd-kit
      // al soltar; el hueco de la librería sí se mueve aquí.
      if (from && from.id === targetBlockId) {
        if (data.type !== 'library' || overData.type !== 'exercise' || overData.exId === movingId) return prev;
        const oldIndex = target.exercises.findIndex(e => e.id === movingId);
        const newIndex = target.exercises.findIndex(e => e.id === overData.exId);
        if (oldIndex === newIndex) return prev;
        return {
          ...prev,
          blocks: prev.blocks.map(b => b.id !== target.id ? b : {
            ...b,
            exercises: arrayMove(b.exercises, oldIndex, newIndex).map((e, i) => ({ ...e, order: i + 1 }))
          })
        };
      }

      // A otro bloque (o primera vez que el de la librería entra en uno)
      const moving = from
        ? from.exercises.find(e => e.id === movingId)
        : entradaNueva(exerciseById.get(String(data.exerciseId)) || { id: data.exerciseId }, movingId);
      let insertAt = target.exercises.length;
      if (overData.type === 'exercise') {
        const overIndex = target.exercises.findIndex(e => e.id === overData.exId);
        if (overIndex >= 0) insertAt = overIndex + (below ? 1 : 0);
      }
      justMoved.current = true;
      requestAnimationFrame(() => { justMoved.current = false; });
      return {
        ...prev,
        blocks: prev.blocks.map(b => {
          if (from && b.id === from.id) {
            return { ...b, exercises: b.exercises.filter(e => e.id !== movingId).map((e, i) => ({ ...e, order: i + 1 })) };
          }
          if (b.id === target.id) {
            const exs = [...b.exercises];
            exs.splice(insertAt, 0, moving);
            return { ...b, exercises: exs.map((e, i) => ({ ...e, order: i + 1 })) };
          }
          return b;
        })
      };
    });
  };

  const handleDragEnd = ({ active, over }) => {
    const data = active.data.current || {};
    const overData = over?.data.current || {};

    if (!over) {
      // Soltado fuera: se deshace lo movido durante el arrastre.
      if (dragSnapshot.current) setWorkoutForm(prev => ({ ...prev, blocks: dragSnapshot.current }));
      endDrag();
      return;
    }

    if (data.type === 'block') {
      if (overData.type === 'block' && overData.blockId !== data.blockId) {
        setWorkoutForm(prev => {
          const oldIndex = prev.blocks.findIndex(b => b.id === data.blockId);
          const newIndex = prev.blocks.findIndex(b => b.id === overData.blockId);
          return { ...prev, blocks: renumerar(arrayMove(prev.blocks, oldIndex, newIndex)) };
        });
      }
    } else {
      const movingId = data.type === 'library' ? placeholderRef.current : data.exId;
      setWorkoutForm(prev => {
        const block = findBlockOf(prev.blocks, movingId);
        if (!block) return prev;
        if (overData.type !== 'exercise' || overData.blockId !== block.id || overData.exId === movingId) return prev;
        const oldIndex = block.exercises.findIndex(e => e.id === movingId);
        const newIndex = block.exercises.findIndex(e => e.id === overData.exId);
        return {
          ...prev,
          blocks: prev.blocks.map(b => b.id !== block.id ? b : {
            ...b,
            exercises: arrayMove(b.exercises, oldIndex, newIndex).map((e, i) => ({ ...e, order: i + 1 }))
          })
        };
      });
      if (overData.blockId) setActiveBlockId(overData.blockId);
      setFormError(e => (e === SOLO_CARDIO ? e : ''));
    }
    endDrag();
  };

  const handleDragCancel = () => {
    if (dragSnapshot.current) setWorkoutForm(prev => ({ ...prev, blocks: dragSnapshot.current }));
    endDrag();
  };

  useEffect(() => () => document.body.classList.remove('bld-dragging'), []);

  const handleUpdateExerciseField = (blockId, exId, field, value) => {
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => (
        b.id === blockId
          ? { ...b, exercises: b.exercises.map(e => e.id === exId ? { ...e, [field]: value } : e) }
          : b
      ))
    }));
  };

  const toggleInstructions = (exId) => {
    setExpandedInstructions(prev => ({ ...prev, [exId]: !prev[exId] }));
  };

  const handleDeleteExerciseFromBlock = (blockId, exId) => {
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => b.id !== blockId ? b : {
        ...b,
        exercises: b.exercises.filter(e => e.id !== exId).map((e, idx) => ({ ...e, order: idx + 1 }))
      })
    }));
  };

  const handleDuplicateExercise = (blockId, ex) => {
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => {
        if (b.id !== blockId) return b;
        const idx = b.exercises.findIndex(e => e.id === ex.id);
        const exs = [...b.exercises];
        exs.splice(idx + 1, 0, { ...JSON.parse(JSON.stringify(ex)), id: generateUUID() });
        return { ...b, exercises: exs.map((e, i) => ({ ...e, order: i + 1 })) };
      })
    }));
  };

  const handleMoveExercise = (blockId, index, direction) => {
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => {
        if (b.id !== blockId) return b;
        const exs = [...b.exercises];
        const target = index + direction;
        if (target < 0 || target >= exs.length) return b;
        [exs[index], exs[target]] = [exs[target], exs[index]];
        return { ...b, exercises: exs.map((e, idx) => ({ ...e, order: idx + 1 })) };
      })
    }));
  };

  // --- Guardar ---
  async function handleSaveWorkout(e) {
    e?.preventDefault?.();
    setFormError('');

    const trimmedName = workoutForm.name.trim();
    if (!trimmedName) {
      setFormError('El nombre de la sesión es obligatorio.');
      return;
    }
    if (workoutForm.blocks.length === 0) {
      setFormError('Añade al menos un bloque a la sesión.');
      return;
    }
    for (const b of workoutForm.blocks) {
      if (b.exercises.length === 0) {
        setFormError(`El bloque "${b.name}" debe contener al menos un ejercicio.`);
        return;
      }
      const bType = getBlockType(b.type);
      if (Number(b.rounds) < 1) {
        setFormError(`El bloque "${b.name}" debe tener al menos una ${bType.roundsWord ? bType.roundsWord[0] : 'serie'}.`);
        return;
      }
      if (bType.layout === 'intervals' && !(Number(b.intervals?.workValue) > 0)) {
        setFormError(`Indica cuánto dura el trabajo de cada serie en "${b.name}".`);
        return;
      }
      if (bType.layout === 'mixed' && !mixedUsesRounds(b.mixed) && !(Number(b.mixed?.durationMin) > 0)) {
        setFormError(`Indica los minutos del ${b.mixed.format.toUpperCase()} en "${b.name}".`);
        return;
      }
      for (const ex of b.exercises) {
        if (ex.restSeconds < 0) {
          setFormError('El descanso entre series no puede ser negativo.');
          return;
        }
        if (isCardioEntry(ex)) {
          const cv = ex.cardioIntensityValue;
          const ct = ex.cardioIntensityType;
          const range = { zone: [1, 5, 'La zona'], hrmax: [30, 100, 'El % de FC máxima'], rpe: [1, 10, 'El RPE'] }[ct];
          if (range && cv !== null && cv !== '' && (Number(cv) < range[0] || Number(cv) > range[1])) {
            setFormError(`${range[2]} de un ejercicio del bloque "${b.name}" debe estar entre ${range[0]} y ${range[1]}.`);
            return;
          }
          continue;
        }
        const v = ex.intensityValue;
        if (ex.intensityType && v !== null && (v < (ex.intensityType === 'rpe' ? 1 : 0) || v > 10)) {
          setFormError(`El ${ex.intensityType.toUpperCase()} de un ejercicio del bloque "${b.name}" debe estar entre ${ex.intensityType === 'rpe' ? 1 : 0} y 10.`);
          return;
        }
      }
    }

    const payload = {
      name: trimmedName,
      description: workoutForm.description.trim(),
      estimatedDurationMinutes: Number(workoutForm.estimatedDurationMinutes) || 45,
      tags: workoutForm.tags,
      // null = automático (con merge, null borra la elección anterior)
      kindOverride: workoutForm.kindOverride || null,
      blocks: workoutForm.blocks.map(b => {
        const layout = getBlockType(b.type).layout;
        const out = {
          ...b,
          name: b.name.trim() || getBlockType(b.type).defaultName,
          description: b.description.trim(),
          // Sin valor, el tipo de intensidad no sirve de nada: se guarda vacío.
          exercises: b.exercises.map(ex => {
            let clean = ex.intensityType && ex.intensityValue !== null
              ? ex
              : { ...ex, intensityType: '', intensityValue: null };
            if (isCardioEntry(clean) && (clean.cardioIntensityValue === null || clean.cardioIntensityValue === '')) {
              clean = { ...clean, cardioIntensityType: '', cardioIntensityValue: null };
            }
            return clean;
          })
        };
        // La estructura de cardio solo se guarda en su tipo de bloque.
        if (layout !== 'intervals') delete out.intervals;
        if (layout !== 'mixed') delete out.mixed;
        if (layout !== 'continuous') delete out.continuous;
        // Cardio continuo: el "Trabajo" del bloque pasa a cada ejercicio, así
        // el portal, la vista previa y el PDF lo leen igual que siempre.
        if (layout === 'continuous') {
          const w = normalizeContinuous(out.continuous);
          out.continuous = w;
          if (w.workValue !== null && w.workValue > 0) {
            out.exercises = out.exercises.map(ex => (isCardioEntry(ex)
              ? { ...ex, doseUnit: w.workUnit, doseValue: w.workValue, cardioIntensityType: w.workIntensityValue === null || w.workIntensityValue === '' ? '' : w.workIntensityType, cardioIntensityValue: w.workIntensityValue === '' ? null : w.workIntensityValue }
              : ex));
          }
        }
        return out;
      })
    };

    if (editingWorkout) {
      payload.id = editingWorkout.id;
      payload.createdAt = editingWorkout.createdAt;
      // El objetivo antiguo ya va dentro de la descripción.
      ['objective', 'goal', 'objectives'].forEach(k => { if (k in editingWorkout) payload[k] = null; });
    }

    try {
      const saved = await storage.saveWorkout(payload);
      toast.success('Sesión guardada');
      if (onSave) onSave(saved);
      onClose();
    } catch (err) {
      setFormError(err.message || 'No se pudo guardar la sesión.');
    }
  }

  // --- Biblioteca ---
  const { isFavorite } = useExerciseFavorites(exercises);
  const filteredLibrary = useMemo(() => {
    let result = exercises;
    if (onlyFavorites) {
      result = result.filter(ex => isFavorite(ex.id));
    }
    if (kindFilter !== 'all') {
      result = result.filter(ex => matchesKindFilter(ex, kindFilter));
    }
    if (catFilter !== 'all') {
      result = result.filter(ex => getExerciseCategoryIds(ex).includes(String(catFilter)));
    }
    if (subcatFilter !== 'all') {
      result = result.filter(ex => getExerciseSubcategoryIds(ex).includes(String(subcatFilter)));
    }
    if (search.trim()) {
      const query = stripAccents(search);
      result = result.filter(ex => stripAccents(ex.name).includes(query));
    }
    return [...result].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));
  }, [exercises, kindFilter, catFilter, subcatFilter, search, onlyFavorites, isFavorite]);

  // Opciones de los desplegables de Categoría y Subcategoría (con una
  // categoría elegida, solo sus subcategorías; si no, todas agrupadas).
  const filterOptions = useMemo(
    () => buildCategoryFilterOptions(categories, subcategories, catFilter === 'all' ? null : catFilter),
    [categories, subcategories, catFilter]
  );

  const exerciseById = useMemo(() => new Map(exercises.map(e => [String(e.id), e])), [exercises]);
  // Para el title de cada barra de la franja por zonas.
  const withNames = (block) => ({
    ...block,
    exercises: block.exercises.map(e => ({ ...e, exerciseName: exerciseById.get(String(e.exerciseId))?.name || '' }))
  });
  const totalEjercicios = workoutForm.blocks.reduce((n, b) => n + b.exercises.length, 0);
  const activeBlock = workoutForm.blocks.find(b => b.id === activeBlockId);

  return (
    <div className="wb__container bld">
      <PageHeader
        className="ph--bar"
        title={editingWorkout ? 'Editar sesión' : 'Nueva sesión'}
        subtitle={`${workoutForm.blocks.length} bloque${workoutForm.blocks.length === 1 ? '' : 's'} · ${totalEjercicios} ejercicio${totalEjercicios === 1 ? '' : 's'}`}
        actions={
          <>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={handleExit}>
              <X size={16} strokeWidth={2} aria-hidden="true" />
              Salir del constructor
            </button>
            <button type="button" className="ph__btn" onClick={handleSaveWorkout}>
              <Save size={16} strokeWidth={2} aria-hidden="true" />
              Guardar sesión
            </button>
          </>
        }
      />

      <DndContext
        sensors={sensors}
        collisionDetection={builderCollision}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
        accessibility={{ screenReaderInstructions: { draggable: 'Para reordenar con teclado usa los botones Subir y Bajar.' } }}
      >
      <div className="bld__grid" ref={gridRef} style={{ '--lib-w': `${libWidth}px` }}>
        {/* ══ IZQUIERDA: EJERCICIOS ══ */}
        <aside className="bld__lib" aria-labelledby="bld-lib-title">
          <div className="bld__lib-head">
            <h2 id="bld-lib-title" className="bld__lib-title">Ejercicios</h2>
            <div className="bld__lib-actions">
              <button type="button" className="bld__mini-btn" onClick={() => setShowCatalogModal(true)} title="Categorías de ejercicios" aria-label="Gestionar categorías de ejercicios">
                <Tags size={15} strokeWidth={2} aria-hidden="true" />
              </button>
              <button type="button" className="bld__mini-btn bld__mini-btn--primary" onClick={() => setShowFormModal(true)}>
                <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
                Crear
              </button>
            </div>
          </div>

          <div className="bld__lib-search">
            <Search size={15} strokeWidth={2} aria-hidden="true" />
            <input
              type="search"
              placeholder="Buscar por nombre…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              aria-label="Buscar ejercicio por nombre"
            />
          </div>

          <SegmentedControl
            size="sm"
            className="bld__lib-kind"
            ariaLabel="Tipo de ejercicio"
            options={KIND_FILTER_OPTIONS}
            value={kindFilter}
            onChange={setKindFilter}
          />

          <div className="bld__lib-filters">
            <FilterSelect
              size="sm"
              placeholder="Categoría"
              ariaLabel="Filtrar por categoría"
              searchPlaceholder="Buscar categoría…"
              value={catFilter === 'all' ? null : catFilter}
              options={filterOptions.categoryOptions}
              onChange={v => { setCatFilter(v == null ? 'all' : String(v)); setSubcatFilter('all'); }}
            />
            <FilterSelect
              size="sm"
              placeholder="Subcategoría"
              ariaLabel="Filtrar por subcategoría"
              searchPlaceholder="Buscar subcategoría…"
              value={subcatFilter === 'all' ? null : subcatFilter}
              options={filterOptions.subcategoryFilter.options}
              groups={filterOptions.subcategoryFilter.groups}
              onChange={v => setSubcatFilter(v == null ? 'all' : String(v))}
              disabled={filterOptions.subcategoryFilter.options.length === 0}
            />
            <button
              type="button"
              className={`bld__lib-fav ${onlyFavorites ? 'bld__lib-fav--on' : ''}`}
              onClick={() => setOnlyFavorites(v => !v)}
              aria-pressed={onlyFavorites}
              aria-label="Solo favoritos"
              title="Mostrar solo tus ejercicios favoritos"
            >
              <Star size={15} strokeWidth={2.25} fill={onlyFavorites ? 'currentColor' : 'none'} aria-hidden="true" />
            </button>
          </div>

          <ul className="bld__lib-list" aria-label="Ejercicios disponibles">
            {libraryState === 'loading' && <li className="bld__lib-state">Cargando ejercicios…</li>}
            {libraryState === 'error' && (
              <li className="bld__lib-state bld__lib-state--error">
                No se pudieron cargar los ejercicios.
                <button type="button" className="bld__mini-btn" onClick={loadLibraryData}>Reintentar</button>
              </li>
            )}
            {libraryState === 'ready' && filteredLibrary.length === 0 && (
              <li className="bld__lib-state">{exercises.length === 0 ? 'Aún no hay ejercicios: crea el primero.' : onlyFavorites && !exercises.some(ex => isFavorite(ex.id)) ? 'Aún no tienes favoritos: márcalos con la estrella en Ejercicios.' : 'Ningún ejercicio coincide con el filtro.'}</li>
            )}
            {libraryState === 'ready' && filteredLibrary.map(ex => (
              <LibraryDraggable key={ex.id} id={`lib:${ex.id}`} data={{ type: 'library', exerciseId: ex.id }}>
                {({ setNodeRef, listeners, isDragging }) => (
                  <li ref={setNodeRef} {...listeners} className={`bld__lib-card ${isDragging ? 'bld__lib-card--dragging' : ''}`}>
                    <ExerciseThumb image={ex.image} videoUrl={ex.videoUrl} className="bld__thumb bld__thumb--lib" />
                    <button type="button" className="bld__lib-info" onClick={() => setPreviewEx(ex)} title="Ver el ejercicio">
                      <span className="bld__lib-name">
                        {isFavorite(ex.id) && <Star className="bld__lib-star" size={12} strokeWidth={2.25} fill="currentColor" aria-label="Favorito" />}
                        {ex.name}
                      </span>
                      <LibCategoryLine ex={ex} categories={categories} subcategories={subcategories} />
                    </button>
                    <button type="button" className="bld__add" onClick={() => anadirEjercicio(ex)} aria-label={`Añadir ${ex.name}${activeBlock ? ` a ${activeBlock.name}` : ''}`} title="Añadir al bloque seleccionado">
                      <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
                    </button>
                  </li>
                )}
              </LibraryDraggable>
            ))}
          </ul>
        </aside>

        <PanelResizer
          value={libWidth}
          min={LIB_MIN}
          max={LIB_MAX}
          onChange={setLibWidth}
          containerRef={gridRef}
          label="Ancho del panel de ejercicios"
        />

        {/* ══ DERECHA: DATOS Y BLOQUES ══ */}
        <DropList id="column" data={{ type: 'column' }}>
        {({ setNodeRef: setColumnRef }) => (
        <div className="bld__main" ref={setColumnRef}>
          <section className="bld__card bld__meta" aria-label="Datos de la sesión">
            <div className="bld__field bld__field--name">
              <label className="bld__label" htmlFor="wb-name">Nombre de la sesión *</label>
              <input
                id="wb-name"
                type="text"
                className="bld__input bld__input--name"
                placeholder="ej. Fuerza · Tren inferior"
                value={workoutForm.name}
                onChange={e => { setWorkoutForm(w => ({ ...w, name: e.target.value })); setFormError(''); }}
                required
              />
            </div>
            <div className="bld__field bld__field--desc">
              <label className="bld__label" htmlFor="wb-desc">Descripción</label>
              <textarea
                id="wb-desc"
                className="bld__input bld__textarea"
                rows={1}
                placeholder="De qué va la sesión: enfoque, indicaciones generales… Es lo que sale en la lista de sesiones."
                value={workoutForm.description}
                onChange={e => setWorkoutForm(w => ({ ...w, description: e.target.value }))}
              />
            </div>
            <TagSelector
              groups={groupCatalog.groups}
              subgroups={groupCatalog.subgroups}
              clients={tagClients}
              value={workoutForm.tags}
              onChange={tags => setWorkoutForm(w => ({ ...w, tags }))}
            />
            <div className="bld__kind">
              <span className="bld__label" id="wb-kind-label">Tipo de sesión</span>
              <SegmentedControl
                size="sm"
                ariaLabel="Tipo de sesión"
                value={workoutForm.kindOverride || ''}
                onChange={v => setWorkoutForm(w => ({ ...w, kindOverride: v }))}
                options={[
                  { value: '', label: 'Auto', title: 'Se calcula según los bloques' },
                  ...Object.values(SESSION_KINDS).map(k => ({ value: k.id, label: k.label }))
                ]}
              />
              <span className="bld__kind-hint">
                {workoutForm.kindOverride
                  ? 'Elegido por ti'
                  : `Automático: ${SESSION_KINDS[sessionKind(workoutForm.blocks)].label}, según los bloques`}
              </span>
            </div>
          </section>

          {formError && <p className="bld__error" role="alert">{formError}</p>}

          <div className="bld__blocks-head">
            <h2 className="bld__blocks-title">Bloques</h2>
            <AddBlockMenu onAdd={handleAddBlock} targetName={activeBlock?.name} />
          </div>

          {workoutForm.blocks.length === 0 && (
            <div className="bld__empty">
              <p>La sesión aún no tiene bloques.</p>
              <span>Empieza con "Añadir bloque debajo" y elige el tipo: Preparación, Fuerza, Cardio continuo, Intervalos o Mixto.</span>
            </div>
          )}

          <SortableContext items={workoutForm.blocks.map(b => `block:${b.id}`)} strategy={verticalListSortingStrategy}>
          <div className="bld__blocks">
            {workoutForm.blocks.map((block, bIdx) => {
              const type = getBlockType(block.type);
              const isActive = activeBlockId === block.id;
              return (
                <SortableBox key={block.id} id={`block:${block.id}`} data={{ type: 'block', blockId: block.id }} reduceMotion={reduceMotion}>
                {({ setNodeRef, listeners, isDragging, style }) => (
                <section
                  ref={el => {
                    setNodeRef(el);
                    if (el) blockRefs.current.set(block.id, el); else blockRefs.current.delete(block.id);
                  }}
                  {...listeners}
                  className={
                    'bld__block' +
                    (isActive ? ' bld__block--active' : '') +
                    (isDragging ? ' bld__block--ghost' : '')
                  }
                  style={{ ...style, ...blockToneVars(block.type) }}
                  aria-label={`Bloque ${bIdx + 1}: ${block.name || type.label}`}
                  onPointerDown={() => setActiveBlockId(block.id)}
                  onFocusCapture={() => setActiveBlockId(block.id)}
                >
                  <header className="bld__block-top">
                    <span className="bld__grip" title="Arrastra la tarjeta para moverla" aria-hidden="true">
                      <GripVertical size={16} strokeWidth={2} />
                    </span>
                    <span className="block-bar" aria-hidden="true" />
                    <input
                      type="text"
                      className="bld__block-name"
                      value={block.name}
                      onChange={e => handleUpdateBlockField(block.id, 'name', e.target.value)}
                      placeholder="Nombre del bloque"
                      aria-label="Nombre del bloque"
                    />
                    {/* Descripción del bloque: una línea (recortada) en la misma
                        cabecera; al escribir en ella se despliega entera. */}
                    <textarea
                      className="bld__block-desc"
                      rows={1}
                      value={block.description}
                      onChange={e => handleUpdateBlockField(block.id, 'description', e.target.value)}
                      placeholder="Descripción (opcional): la ve el deportista y sale en el PDF"
                      aria-label="Descripción del bloque"
                    />
                    {/* El tipo no se enseña como etiqueta: el color del nombre
                        lo indica. Aquí se puede cambiar si hace falta. */}
                    <select
                      className="bld__type-select"
                      value={type.id}
                      onChange={e => handleChangeBlockType(block.id, e.target.value)}
                      aria-label={`Tipo del bloque ${block.name || bIdx + 1}`}
                      title="Tipo de bloque"
                    >
                      {/* Los bloques libres antiguos conservan su tipo, que no se ofrece en bloques nuevos */}
                      {[...BLOCK_TYPES, ...(type.id === 'free' ? [type] : [])].map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                    {(type.layout !== 'mixed' || mixedUsesRounds(block.mixed)) && (
                    <label className="bld__rounds">
                      <span>{type.roundsLabel}</span>
                      <input
                        type="number"
                        min="1"
                        inputMode="numeric"
                        value={block.rounds}
                        onChange={e => handleUpdateBlockField(block.id, 'rounds', Number(e.target.value) || 1)}
                      />
                    </label>
                    )}
                    <div className="bld__tools">
                      <button type="button" className="bld__icon" onClick={() => handleMoveBlock(bIdx, -1)} disabled={bIdx === 0} aria-label="Subir bloque" title="Subir bloque"><ChevronUp size={16} strokeWidth={2} aria-hidden="true" /></button>
                      <button type="button" className="bld__icon" onClick={() => handleMoveBlock(bIdx, 1)} disabled={bIdx === workoutForm.blocks.length - 1} aria-label="Bajar bloque" title="Bajar bloque"><ChevronDown size={16} strokeWidth={2} aria-hidden="true" /></button>
                      <button type="button" className="bld__icon" onClick={() => handleDuplicateBlock(block)} aria-label="Duplicar bloque" title="Duplicar bloque"><Copy size={15} strokeWidth={2} aria-hidden="true" /></button>
                      <button type="button" className="bld__icon bld__icon--danger" onClick={() => handleDeleteBlock(block.id)} aria-label="Eliminar bloque" title="Eliminar bloque"><Trash2 size={15} strokeWidth={2} aria-hidden="true" /></button>
                    </div>
                  </header>

                  {type.layout === 'intervals' && (
                    <>
                      <IntervalsEditor block={block} onChange={(field, value) => handleUpdateBlockConfig(block.id, 'intervals', field, value)} />
                    </>
                  )}
                  {type.layout === 'continuous' && (
                    <ContinuousEditor block={block} onChange={(field, value) => handleUpdateBlockConfig(block.id, 'continuous', field, value)} />
                  )}
                  {type.layout === 'mixed' && (
                    <>
                      <MixedEditor block={block} onChange={(field, value) => handleUpdateBlockConfig(block.id, 'mixed', field, value)} />
                      <FormatHelp block={block} className="bld__help" />
                    </>
                  )}

                  <SortableContext items={block.exercises.map(e => `ex:${e.id}`)} strategy={verticalListSortingStrategy}>
                  <DropList id={`list:${block.id}`} data={{ type: 'container', blockId: block.id }}>
                  {({ setNodeRef: setListRef, isOver }) => (
                  <ol
                    ref={setListRef}
                    className={`bld__exercises ${isOver && dragInfo && dragInfo.type !== 'block' ? 'bld__exercises--over' : ''}`}
                    aria-label={`Ejercicios de ${block.name || 'este bloque'}`}
                  >
                    {block.exercises.length === 0 && (
                      // Hueco vacío donde soltar (sin texto de ayuda)
                      <li className="bld__drop-hint"><span className="sr-only">Bloque sin ejercicios</span></li>
                    )}
                    {block.exercises.map((ex, exIdx) => {
                      // Si el ejercicio se borró del catálogo se enseña marcado
                      // como roto, para poder quitarlo (antes desaparecía en
                      // silencio y descuadraba la numeración).
                      const original = exerciseById.get(String(ex.exerciseId));
                      const isOrphan = libraryState === 'ready' && !original;
                      const cardioEntry = isCardioEntry(ex);
                      const showCadence = cardioEntry && (cardioMetricsOf(original || { kind: 'cardio' }).includes('cadence') || ex.cadence !== null);
                      const setField = (field, value) => handleUpdateExerciseField(block.id, ex.id, field, value);
                      return (
                        <SortableBox key={ex.id} id={`ex:${ex.id}`} data={{ type: 'exercise', blockId: block.id, exId: ex.id }} reduceMotion={reduceMotion}>
                        {({ setNodeRef: setExRef, listeners: exListeners, isDragging: exDragging, style: exStyle }) => (
                        <li
                          ref={setExRef}
                          {...exListeners}
                          style={exStyle}
                          className={
                            'bld__ex' +
                            (isOrphan ? ' bld__ex--orphan' : '') +
                            (exDragging || ex.id === placeholderId ? ' bld__ex--ghost' : '')
                          }
                        >
                          <div className="bld__ex-row">
                            {/* Mixto: estaciones numeradas */}
                            {type.layout === 'mixed' && (
                              <>
                                <span className="bld__station" aria-label={`Estación ${exIdx + 1}`}>{exIdx + 1}</span>
                                <span className="station-bar" style={{ '--station-color': stationKind(ex).color }} title={stationKind(ex).label} role="img" aria-label={stationKind(ex).label} />
                              </>
                            )}
                            {original ? (
                              <button type="button" className="bld__ex-thumb" onClick={() => setPreviewEx(original)} aria-label={`Ver ${original.name}`}>
                                <ExerciseThumb image={original.image} videoUrl={original.videoUrl} />
                              </button>
                            ) : <ExerciseThumb />}
                            <span className="bld__ex-name">
                              {isOrphan ? 'Ejercicio eliminado del catálogo' : (original?.name || 'Cargando…')}
                            </span>

                            {!isOrphan && cardioEntry && (
                              <div className="bld__ex-fields">
                                {/* En intervalos, duración e intensidad van en la
                                    estructura del bloque: aquí solo la cadencia. */}
                                {type.layout !== 'intervals' && type.layout !== 'continuous' && (
                                  <>
                                    <DoseField unit={ex.doseUnit} value={ex.doseValue} onUnit={v => setField('doseUnit', v)} onValue={v => setField('doseValue', v)} />
                                    <CardioIntensityField type={ex.cardioIntensityType} value={ex.cardioIntensityValue} onType={v => setField('cardioIntensityType', v)} onValue={v => setField('cardioIntensityValue', v)} />
                                  </>
                                )}
                                {showCadence && (
                                  <label className="bld__f bld__f--cad">
                                    <span title="Cadencia (rpm)">Cad.</span>
                                    <input type="number" min="0" inputMode="numeric" placeholder="—" value={ex.cadence ?? ''} onChange={e => setField('cadence', e.target.value === '' ? null : Number(e.target.value))} />
                                  </label>
                                )}
                                <button
                                  type="button"
                                  className={`bld__notes-btn ${ex.instructions ? 'bld__notes-btn--on' : ''}`}
                                  onClick={() => toggleInstructions(ex.id)}
                                  aria-expanded={!!expandedInstructions[ex.id]}
                                >
                                  {ex.instructions ? 'Con notas' : 'Notas'}
                                  <ChevronDown size={13} strokeWidth={2} aria-hidden="true" className={expandedInstructions[ex.id] ? 'bld__rot' : ''} />
                                </button>
                              </div>
                            )}

                            {!isOrphan && !cardioEntry && (
                              <div className="bld__ex-fields">
                                <label className="bld__f bld__f--reps">
                                  <span>Reps</span>
                                  <input type="text" value={ex.plannedReps} onChange={e => handleUpdateExerciseField(block.id, ex.id, 'plannedReps', e.target.value)} />
                                </label>
                                <label className="bld__f bld__f--load">
                                  <span title="Carga en kg">kg</span>
                                  <input type="number" placeholder="—" value={ex.loadValue ?? ''} onChange={e => handleUpdateExerciseField(block.id, ex.id, 'loadValue', e.target.value ? Number(e.target.value) : null)} />
                                </label>
                                {/* En el mixto el descanso es del bloque (entre rondas) */}
                                {type.layout !== 'mixed' && (
                                  <label className="bld__f bld__f--rest">
                                    <span title="Descanso en segundos">Desc. s</span>
                                    <input type="number" min="0" value={ex.restSeconds} onChange={e => handleUpdateExerciseField(block.id, ex.id, 'restSeconds', Number(e.target.value) || 0)} />
                                  </label>
                                )}
                                {/* Objetivo de intensidad: RPE (esfuerzo 1-10) o RIR
                                    (repeticiones en reserva). Lo ve el deportista. */}
                                <div className="bld__f bld__f--int" role="group" aria-label="Intensidad objetivo">
                                  <span className="sr-only">Intensidad</span>
                                  <div className="bld__int">
                                    <select
                                      value={ex.intensityType}
                                      onChange={e => {
                                        const t = e.target.value;
                                        handleUpdateExerciseField(block.id, ex.id, 'intensityType', t);
                                        if (!t) handleUpdateExerciseField(block.id, ex.id, 'intensityValue', null);
                                      }}
                                      aria-label="Tipo de intensidad"
                                    >
                                      <option value="">—</option>
                                      <option value="rpe">RPE</option>
                                      <option value="rir">RIR</option>
                                    </select>
                                    <input
                                      type="number"
                                      inputMode="decimal"
                                      step="0.5"
                                      min={ex.intensityType === 'rpe' ? 1 : 0}
                                      max="10"
                                      placeholder={ex.intensityType === 'rir' ? '2' : ex.intensityType === 'rpe' ? '8' : ''}
                                      value={ex.intensityValue ?? ''}
                                      disabled={!ex.intensityType}
                                      onChange={e => handleUpdateExerciseField(block.id, ex.id, 'intensityValue', e.target.value === '' ? null : Number(e.target.value))}
                                      aria-label={ex.intensityType ? `Valor de ${ex.intensityType.toUpperCase()}` : 'Elige RPE o RIR primero'}
                                    />
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className={`bld__notes-btn ${ex.instructions ? 'bld__notes-btn--on' : ''}`}
                                  onClick={() => toggleInstructions(ex.id)}
                                  aria-expanded={!!expandedInstructions[ex.id]}
                                >
                                  {ex.instructions ? 'Con notas' : 'Notas'}
                                  <ChevronDown size={13} strokeWidth={2} aria-hidden="true" className={expandedInstructions[ex.id] ? 'bld__rot' : ''} />
                                </button>
                              </div>
                            )}

                            <div className="bld__tools">
                              <button type="button" className="bld__icon" onClick={() => handleMoveExercise(block.id, exIdx, -1)} disabled={exIdx === 0} aria-label="Subir ejercicio" title="Subir"><ChevronUp size={15} strokeWidth={2} aria-hidden="true" /></button>
                              <button type="button" className="bld__icon" onClick={() => handleMoveExercise(block.id, exIdx, 1)} disabled={exIdx === block.exercises.length - 1} aria-label="Bajar ejercicio" title="Bajar"><ChevronDown size={15} strokeWidth={2} aria-hidden="true" /></button>
                              <button type="button" className="bld__icon" onClick={() => handleDuplicateExercise(block.id, ex)} aria-label="Duplicar ejercicio" title="Duplicar"><Copy size={14} strokeWidth={2} aria-hidden="true" /></button>
                              <button type="button" className="bld__icon bld__icon--danger" onClick={() => handleDeleteExerciseFromBlock(block.id, ex.id)} aria-label="Quitar ejercicio" title="Quitar"><Trash2 size={14} strokeWidth={2} aria-hidden="true" /></button>
                            </div>
                          </div>

                          {isOrphan ? (
                            <p className="bld__orphan-hint">El ejercicio original ya no está en la biblioteca. Quítalo y añade otro si hace falta.</p>
                          ) : expandedInstructions[ex.id] && (
                            <textarea
                              className="bld__input bld__ex-notes"
                              rows={2}
                              placeholder="Lo que verá el cliente: técnica, tempo, sensaciones, avisos…"
                              value={ex.instructions}
                              onChange={e => handleUpdateExerciseField(block.id, ex.id, 'instructions', e.target.value)}
                              aria-label="Instrucciones para el cliente"
                              autoFocus
                            />
                          )}
                        </li>
                        )}
                        </SortableBox>
                      );
                    })}
                  </ol>
                  )}
                  </DropList>
                  </SortableContext>
                  {(type.layout === 'continuous' || type.layout === 'intervals') && (
                    <ZoneStrip className="bld__zstrip bld__zstrip--after" segments={blockZoneSegments(withNames(block))} />
                  )}
                </section>
                )}
                </SortableBox>
              );
            })}
          </div>
          </SortableContext>

          {workoutForm.blocks.length > 0 && (
            <AddBlockMenu className="abm--bottom" onAdd={handleAddBlock} targetName={activeBlock?.name} />
          )}
        </div>
        )}
        </DropList>
      </div>

      {/* Copia que sigue al puntero mientras se arrastra */}
      <DragOverlay dropAnimation={reduceMotion ? null : { duration: 180, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' }}>
        {dragInfo ? <DragPreview info={dragInfo} blocks={workoutForm.blocks} exerciseById={exerciseById} /> : null}
      </DragOverlay>
      </DndContext>

      {/* Vista del ejercicio: si tiene vídeo de YouTube se reproduce aquí. */}
      {previewEx && (
        <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-label={previewEx.name} {...overlayCloseProps(() => setPreviewEx(null))}>
          <div className="el__modal" style={{ maxWidth: '720px' }} onClick={e => e.stopPropagation()}>
            <div className="el__modal-header">
              <h2 className="el__modal-title">{previewEx.name}</h2>
              <button className="el__modal-close" onClick={() => setPreviewEx(null)} aria-label="Cerrar">✕</button>
            </div>
            <div className="el__modal-body" style={{ padding: '0 24px 24px', fontSize: '0.8125rem', color: 'var(--gray-600)', lineHeight: '1.5' }}>
              {getYouTubeEmbedUrl(previewEx.videoUrl) ? (
                <div className={`el__video-aspect wb__preview-video ${isYouTubeShorts(previewEx.videoUrl) ? 'el__video-aspect--vertical' : ''}`}>
                  <iframe
                    src={`${getYouTubeEmbedUrl(previewEx.videoUrl)}&autoplay=1`}
                    title={`Vídeo de ${previewEx.name}`}
                    frameBorder="0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : previewEx.image && (
                <img src={previewEx.image} alt={previewEx.name} className="wb__preview-img" />
              )}
              <p><strong>Descripción:</strong> {previewEx.description || 'Sin descripción.'}</p>
              {previewEx.technicalInstructions && <p style={{ marginTop: '8px' }}><strong>Instrucciones técnicas:</strong> {previewEx.technicalInstructions}</p>}
              {previewEx.videoUrl && !getYouTubeEmbedUrl(previewEx.videoUrl) && (
                <p style={{ marginTop: '8px' }}>
                  <a href={previewEx.videoUrl} target="_blank" rel="noopener noreferrer">Ver vídeo</a>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {showFormModal && (
        <ExerciseFormModal
          editingEx={null}
          onClose={() => setShowFormModal(false)}
          onSave={loadLibraryData}
        />
      )}

      {showCatalogModal && (
        <ExerciseCategoryManager
          onClose={() => setShowCatalogModal(false)}
          onRefresh={loadLibraryData}
        />
      )}
    </div>
  );
}
