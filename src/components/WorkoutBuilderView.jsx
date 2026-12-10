import { useState, useEffect, useMemo, useRef } from 'react';
import { toast } from '../utils/toast';
import { X, Save, ChevronUp, ChevronDown, Copy, Trash2, Dumbbell, Plus, Search, Tags, GripVertical } from 'lucide-react';
import PageHeader from './ui/PageHeader';
import { useUnsavedChangesGuard } from '../utils/unsavedChanges';
import { storage, KEYS, generateUUID } from '../services/storage';
import { getYouTubeThumbnail, getYouTubeEmbedUrl, isYouTubeShorts } from '../utils/youtubeHelpers';
import { getExerciseCategoryIds, getExerciseCategoryNames, sortByName } from '../utils/exerciseCatalog';
import ExerciseFormModal from './ExerciseFormModal';
import GlobalCatalogModal from './GlobalCatalogModal';
import { overlayCloseProps } from '../utils/overlayClose';
import { loadGroupCatalog, getTagIds } from '../utils/clientGroups';
import { getBlockType } from '../utils/blockTypes';
import TagSelector from './builder/TagSelector';
import AddBlockMenu from './builder/AddBlockMenu';
import './builder/Builder.css';

function stripAccents(str) {
  if (!str) return '';
  return str.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// Miniatura del ejercicio (en su fila del bloque y en la biblioteca): con
// solo texto, distinguir ejercicios parecidos (p. ej. "Sentadilla" y
// "Sentadilla Goblet") obligaba a leer el nombre entero.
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

function normalizarEjercicio(e, i) {
  return {
    id: e.id || generateUUID(),
    exerciseId: e.exerciseId,
    order: e.order || i + 1,
    plannedReps: e.plannedReps ?? '10',
    loadValue: e.loadValue ?? null,
    restSeconds: e.restSeconds ?? 90,
    instructions: migrarInstrucciones(e)
  };
}

function normalizarBloque(b) {
  return {
    id: b.id || generateUUID(),
    type: b.type && getBlockType(b.type).id === b.type ? b.type : 'free',
    name: b.name || 'Bloque',
    description: b.description || '',
    order: b.order || 1,
    rounds: Number(b.rounds) || 1,
    exercises: (b.exercises || []).map(normalizarEjercicio)
  };
}

function bloqueNuevo(type) {
  return {
    id: generateUUID(),
    type: type.id,
    name: type.defaultName,
    description: '',
    order: 1,
    rounds: type.defaultRounds,
    exercises: []
  };
}

const renumerar = (blocks) => blocks.map((b, i) => ({ ...b, order: i + 1 }));

export default function WorkoutBuilderView({
  editingWorkout = null,
  onClose,
  onSave
}) {
  // Ejercicios y categorías de la biblioteca
  const [exercises, setExercises] = useState([]);
  const [categories, setCategories] = useState([]);
  const [libraryState, setLibraryState] = useState('loading'); // loading | ready | error

  // Filtros de la biblioteca (columna izquierda)
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  // Modales embebidos
  const [showFormModal, setShowFormModal] = useState(false);
  const [previewEx, setPreviewEx] = useState(null);
  const [showCatalogModal, setShowCatalogModal] = useState(false);

  const [workoutForm, setWorkoutForm] = useState({
    name: '',
    description: '',
    estimatedDurationMinutes: 45,
    tags: { groupIds: [], subgroupIds: [], clientIds: [] },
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
  const [dropBlockId, setDropBlockId] = useState('');
  const [arrastre, setArrastre] = useState(null);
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
      const [dbExs, dbCats] = await Promise.all([
        storage.getExercises(),
        storage.getEntities(KEYS.EX_CATEGORIES)
      ]);
      setExercises(dbExs);
      setCategories(sortByName(dbCats));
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
    const nuevo = bloqueNuevo(type);
    setWorkoutForm(prev => {
      const idx = prev.blocks.findIndex(b => b.id === activeBlockId);
      const blocks = [...prev.blocks];
      blocks.splice(idx >= 0 ? idx + 1 : blocks.length, 0, nuevo);
      return { ...prev, blocks: renumerar(blocks) };
    });
    setActiveBlockId(nuevo.id);
    pendingFocus.current = nuevo.id;
  };

  const handleUpdateBlockField = (blockId, field, value) => {
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => b.id === blockId ? { ...b, [field]: value } : b)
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
      name: `${block.name} (copia)`,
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
  const anadirEjercicio = (exercise, blockId) => {
    const destino = blockId || activeBlockId || workoutForm.blocks[workoutForm.blocks.length - 1]?.id;
    if (!destino) {
      setFormError('Añade un bloque antes de meter ejercicios.');
      return;
    }
    const nuevo = normalizarEjercicio({ exerciseId: exercise.id, plannedReps: '10', restSeconds: 90, instructions: '' }, 0);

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

  // Arrastrar desde la biblioteca o reordenar bloques por el asa.
  const handleDragStartLibrary = (e, exercise) => {
    setArrastre({ tipo: 'biblioteca', exerciseId: String(exercise.id) });
    e.dataTransfer.setData('text/plain', String(exercise.id));
    e.dataTransfer.effectAllowed = 'copy';
  };
  const handleDragStartBlock = (e, blockId) => {
    setArrastre({ tipo: 'bloque', blockId });
    e.dataTransfer.setData('text/plain', blockId);
    e.dataTransfer.effectAllowed = 'move';
  };
  const handleDragEnd = () => { setArrastre(null); setDropBlockId(''); };
  const handleDragOverBlock = (e, blockId) => {
    if (!arrastre) return;
    e.preventDefault();
    if (arrastre.tipo === 'bloque') {
      if (arrastre.blockId !== blockId) {
        setWorkoutForm(prev => {
          const desde = prev.blocks.findIndex(b => b.id === arrastre.blockId);
          const hasta = prev.blocks.findIndex(b => b.id === blockId);
          if (desde < 0 || hasta < 0) return prev;
          const blocks = [...prev.blocks];
          const [movido] = blocks.splice(desde, 1);
          blocks.splice(hasta, 0, movido);
          return { ...prev, blocks: renumerar(blocks) };
        });
      }
      return;
    }
    if (dropBlockId !== blockId) setDropBlockId(blockId);
  };
  const handleDropOnBlock = (e, blockId) => {
    e.preventDefault();
    if (arrastre?.tipo === 'biblioteca') {
      const exercise = exercises.find(x => String(x.id) === String(arrastre.exerciseId));
      if (exercise) anadirEjercicio(exercise, blockId);
    }
    handleDragEnd();
  };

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
      if (Number(b.rounds) < 1) {
        setFormError(`El bloque "${b.name}" debe tener al menos una serie.`);
        return;
      }
      for (const ex of b.exercises) {
        if (ex.restSeconds < 0) {
          setFormError('El descanso entre series no puede ser negativo.');
          return;
        }
      }
    }

    const payload = {
      name: trimmedName,
      description: workoutForm.description.trim(),
      estimatedDurationMinutes: Number(workoutForm.estimatedDurationMinutes) || 45,
      tags: workoutForm.tags,
      blocks: workoutForm.blocks.map(b => ({
        ...b,
        name: b.name.trim() || getBlockType(b.type).defaultName,
        description: b.description.trim()
      }))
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
  const filteredLibrary = useMemo(() => {
    let result = exercises;
    if (catFilter !== 'all') {
      result = result.filter(ex => getExerciseCategoryIds(ex).includes(String(catFilter)));
    }
    if (search.trim()) {
      const query = stripAccents(search);
      result = result.filter(ex => stripAccents(ex.name).includes(query));
    }
    return [...result].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));
  }, [exercises, catFilter, search]);

  const exerciseById = useMemo(() => new Map(exercises.map(e => [String(e.id), e])), [exercises]);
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

      <div className="bld__grid">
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

          <div className="bld__pills" role="group" aria-label="Filtrar por categoría">
            <button type="button" className={`bld__pill ${catFilter === 'all' ? 'bld__pill--on' : ''}`} aria-pressed={catFilter === 'all'} onClick={() => setCatFilter('all')}>Todos</button>
            {categories.map(c => (
              <button key={c.id} type="button" className={`bld__pill ${catFilter === String(c.id) ? 'bld__pill--on' : ''}`} aria-pressed={catFilter === String(c.id)} onClick={() => setCatFilter(String(c.id))}>
                {c.name}
              </button>
            ))}
          </div>

          <p className="bld__lib-hint">
            Arrastra un ejercicio a un bloque, o pulsa <strong>+</strong> para añadirlo
            {activeBlock ? <> a <strong>{activeBlock.name || 'el bloque seleccionado'}</strong></> : ' al último bloque'}.
          </p>

          <ul className="bld__lib-list" aria-label="Ejercicios disponibles">
            {libraryState === 'loading' && <li className="bld__lib-state">Cargando ejercicios…</li>}
            {libraryState === 'error' && (
              <li className="bld__lib-state bld__lib-state--error">
                No se pudieron cargar los ejercicios.
                <button type="button" className="bld__mini-btn" onClick={loadLibraryData}>Reintentar</button>
              </li>
            )}
            {libraryState === 'ready' && filteredLibrary.length === 0 && (
              <li className="bld__lib-state">{exercises.length === 0 ? 'Aún no hay ejercicios: crea el primero.' : 'Ningún ejercicio coincide con el filtro.'}</li>
            )}
            {libraryState === 'ready' && filteredLibrary.map(ex => (
              <li
                key={ex.id}
                className="bld__lib-card"
                draggable
                onDragStart={e => handleDragStartLibrary(e, ex)}
                onDragEnd={handleDragEnd}
              >
                <ExerciseThumb image={ex.image} videoUrl={ex.videoUrl} />
                <button type="button" className="bld__lib-info" onClick={() => setPreviewEx(ex)} title="Ver el ejercicio">
                  <span className="bld__lib-name">{ex.name}</span>
                  <span className="bld__lib-detail">{getExerciseCategoryNames(ex, categories).join(', ') || 'Sin categoría'}</span>
                </button>
                <button type="button" className="bld__add" onClick={() => anadirEjercicio(ex)} aria-label={`Añadir ${ex.name}${activeBlock ? ` a ${activeBlock.name}` : ''}`} title="Añadir al bloque seleccionado">
                  <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* ══ DERECHA: DATOS Y BLOQUES ══ */}
        <div className="bld__main">
          <section className="bld__card bld__meta" aria-label="Datos de la sesión">
            <div className="bld__field">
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
            <div className="bld__field">
              <label className="bld__label" htmlFor="wb-desc">Descripción</label>
              <textarea
                id="wb-desc"
                className="bld__input bld__textarea"
                rows={2}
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
          </section>

          {formError && <p className="bld__error" role="alert">{formError}</p>}

          <div className="bld__blocks-head">
            <h2 className="bld__blocks-title">Bloques</h2>
            <AddBlockMenu onAdd={handleAddBlock} targetName={activeBlock?.name} />
          </div>

          {workoutForm.blocks.length === 0 && (
            <div className="bld__empty">
              <p>La sesión aún no tiene bloques.</p>
              <span>Empieza con "Añadir bloque debajo" y elige el tipo: Preparación, Fuerza en circuito o Fuerza con un ejercicio.</span>
            </div>
          )}

          <div className="bld__blocks">
            {workoutForm.blocks.map((block, bIdx) => {
              const type = getBlockType(block.type);
              const isActive = activeBlockId === block.id;
              return (
                <section
                  key={block.id}
                  ref={el => { if (el) blockRefs.current.set(block.id, el); else blockRefs.current.delete(block.id); }}
                  className={
                    'bld__block' +
                    (isActive ? ' bld__block--active' : '') +
                    (dropBlockId === block.id ? ' bld__block--drop' : '') +
                    (arrastre?.tipo === 'bloque' && arrastre.blockId === block.id ? ' bld__block--dragging' : '')
                  }
                  style={{ '--type-fg': type.tone.fg, '--type-bg': type.tone.bg, '--type-border': type.tone.border }}
                  aria-label={`Bloque ${bIdx + 1}: ${block.name || type.label}`}
                  onMouseDown={() => setActiveBlockId(block.id)}
                  onFocusCapture={() => setActiveBlockId(block.id)}
                  onDragOver={e => handleDragOverBlock(e, block.id)}
                  onDragLeave={() => setDropBlockId('')}
                  onDrop={e => handleDropOnBlock(e, block.id)}
                >
                  <header className="bld__block-top">
                    <span
                      className="bld__grip"
                      draggable
                      onDragStart={e => handleDragStartBlock(e, block.id)}
                      onDragEnd={handleDragEnd}
                      title="Arrastra para reordenar el bloque"
                      aria-hidden="true"
                    >
                      <GripVertical size={16} strokeWidth={2} />
                    </span>
                    <span className="bld__type">{type.label}</span>
                    <span className="bld__block-num">Bloque {bIdx + 1}</span>
                    <div className="bld__tools">
                      <button type="button" className="bld__icon" onClick={() => handleMoveBlock(bIdx, -1)} disabled={bIdx === 0} aria-label="Subir bloque" title="Subir bloque"><ChevronUp size={16} strokeWidth={2} aria-hidden="true" /></button>
                      <button type="button" className="bld__icon" onClick={() => handleMoveBlock(bIdx, 1)} disabled={bIdx === workoutForm.blocks.length - 1} aria-label="Bajar bloque" title="Bajar bloque"><ChevronDown size={16} strokeWidth={2} aria-hidden="true" /></button>
                      <button type="button" className="bld__icon" onClick={() => handleDuplicateBlock(block)} aria-label="Duplicar bloque" title="Duplicar bloque"><Copy size={15} strokeWidth={2} aria-hidden="true" /></button>
                      <button type="button" className="bld__icon bld__icon--danger" onClick={() => handleDeleteBlock(block.id)} aria-label="Eliminar bloque" title="Eliminar bloque"><Trash2 size={15} strokeWidth={2} aria-hidden="true" /></button>
                    </div>
                  </header>

                  <div className="bld__block-fields">
                    <input
                      type="text"
                      className="bld__block-name"
                      value={block.name}
                      onChange={e => handleUpdateBlockField(block.id, 'name', e.target.value)}
                      placeholder="Nombre del bloque"
                      aria-label="Nombre del bloque"
                    />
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
                  </div>
                  <textarea
                    className="bld__block-desc"
                    rows={1}
                    value={block.description}
                    onChange={e => handleUpdateBlockField(block.id, 'description', e.target.value)}
                    placeholder="Descripción del bloque (opcional): la ve el deportista y sale en el PDF"
                    aria-label="Descripción del bloque"
                  />

                  <ol className="bld__exercises" aria-label={`Ejercicios de ${block.name || 'este bloque'}`}>
                    {block.exercises.length === 0 && (
                      <li className="bld__drop-hint">Arrastra aquí un ejercicio de la izquierda, o pulsa su <strong>+</strong>.</li>
                    )}
                    {block.exercises.map((ex, exIdx) => {
                      // Si el ejercicio se borró del catálogo se enseña marcado
                      // como roto, para poder quitarlo (antes desaparecía en
                      // silencio y descuadraba la numeración).
                      const original = exerciseById.get(String(ex.exerciseId));
                      const isOrphan = libraryState === 'ready' && !original;
                      return (
                        <li key={ex.id} className={`bld__ex ${isOrphan ? 'bld__ex--orphan' : ''}`}>
                          <div className="bld__ex-row">
                            {original ? (
                              <button type="button" className="bld__ex-thumb" onClick={() => setPreviewEx(original)} aria-label={`Ver ${original.name}`}>
                                <ExerciseThumb image={original.image} videoUrl={original.videoUrl} />
                              </button>
                            ) : <ExerciseThumb />}
                            <span className="bld__ex-name">
                              {isOrphan ? 'Ejercicio eliminado del catálogo' : (original?.name || 'Cargando…')}
                            </span>

                            {!isOrphan && (
                              <div className="bld__ex-fields">
                                <label className="bld__f bld__f--reps">
                                  <span>Reps</span>
                                  <input type="text" value={ex.plannedReps} onChange={e => handleUpdateExerciseField(block.id, ex.id, 'plannedReps', e.target.value)} />
                                </label>
                                <label className="bld__f bld__f--load">
                                  <span>Carga (kg)</span>
                                  <input type="number" placeholder="—" value={ex.loadValue ?? ''} onChange={e => handleUpdateExerciseField(block.id, ex.id, 'loadValue', e.target.value ? Number(e.target.value) : null)} />
                                </label>
                                <label className="bld__f bld__f--rest">
                                  <span>Desc. (s)</span>
                                  <input type="number" min="0" value={ex.restSeconds} onChange={e => handleUpdateExerciseField(block.id, ex.id, 'restSeconds', Number(e.target.value) || 0)} />
                                </label>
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
                      );
                    })}
                  </ol>
                </section>
              );
            })}
          </div>

          {workoutForm.blocks.length > 0 && (
            <AddBlockMenu className="abm--bottom" onAdd={handleAddBlock} targetName={activeBlock?.name} />
          )}
        </div>
      </div>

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
        <GlobalCatalogModal
          contextKeys={[KEYS.EX_CATEGORIES, KEYS.EX_SUBCATEGORIES]}
          initialActiveKey={KEYS.EX_CATEGORIES}
          title="Administración de categorías"
          onClose={() => setShowCatalogModal(false)}
          onRefresh={loadLibraryData}
        />
      )}
    </div>
  );
}
