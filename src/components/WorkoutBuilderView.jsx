import { useState, useEffect, useMemo } from 'react';
import { toast } from '../utils/toast';
import { X, Save } from 'lucide-react';
import PageHeader from './ui/PageHeader';
import { useUnsavedChangesGuard } from '../utils/unsavedChanges';
import { storage, KEYS, generateUUID } from '../services/storage';
import { getYouTubeThumbnail, getYouTubeEmbedUrl, isYouTubeShorts } from '../utils/youtubeHelpers';
import { getExerciseCategoryIds, getExerciseSubcategoryIds, getExerciseCategoryNames, sortByName } from '../utils/exerciseCatalog';
import ExerciseFormModal from './ExerciseFormModal';
import GlobalCatalogModal from './GlobalCatalogModal';
import { overlayCloseProps } from '../utils/overlayClose';
import GroupPicker from './GroupPicker';
import { loadGroupCatalog, getTagIds, groupDisplayName } from '../utils/clientGroups';

function stripAccents(str) {
  if (!str) return '';
  return str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Miniatura del ejercicio (en su fila del bloque y en la biblioteca de la
// derecha): con solo texto, distinguir ejercicios parecidos (p. ej.
// "Sentadilla" y "Sentadilla Goblet") obligaba a leer el nombre entero.
function ExerciseThumb({ image, videoUrl, name, className = 'wb__exercise-thumb' }) {
  const [imgError, setImgError] = useState(false);
  const src = (!imgError && image) ? image : (!imgError ? getYouTubeThumbnail(videoUrl) : null);

  if (!src) {
    return (
      <span className={`${className} wb__exercise-thumb--empty`} aria-hidden="true">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <rect x="3" y="3" width="18" height="18" rx="2"/>
          <circle cx="9" cy="9" r="2"/>
          <path d="M21 15l-5-5L5 21"/>
        </svg>
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      className={className}
      loading="lazy"
      onError={() => setImgError(true)}
      title={name}
    />
  );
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

function normalizarBloque(b) {
  return {
    id: b.id || generateUUID(),
    name: b.name || 'Bloque',
    order: b.order || 1,
    rounds: Number(b.rounds) || 1,
    exercises: (b.exercises || []).map((e, i) => ({
      id: e.id || generateUUID(),
      exerciseId: e.exerciseId,
      order: e.order || i + 1,
      plannedReps: e.plannedReps ?? '10',
      loadValue: e.loadValue ?? null,
      restSeconds: e.restSeconds ?? 90,
      instructions: migrarInstrucciones(e)
    }))
  };
}

function bloqueVacio(orden) {
  return {
    id: generateUUID(),
    name: orden === 1 ? 'Calentamiento' : `Bloque ${orden}`,
    order: orden,
    rounds: 1,
    exercises: []
  };
}

export default function WorkoutBuilderView({
  editingWorkout = null,
  onClose,
  onSave
}) {
  // Ejercicios y Catálogos de la biblioteca
  const [exercises, setExercises] = useState([]);
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);

  // Estados de la biblioteca (Filtros del lateral derecho)
  const [search, setSearch] = useState('');
  const [selectedCatFilter, setSelectedCatFilter] = useState('Todas');
  const [librarySort, setLibrarySort] = useState('name'); // 'name' | 'recent'
  const [selectedSubcatFilter, setSelectedSubcatFilter] = useState('Todas');

  // Modales embebidos
  const [showFormModal, setShowFormModal] = useState(false);
  const [previewEx, setPreviewEx] = useState(null);
  const [showCatalogModal, setShowCatalogModal] = useState(false);

  // Ficha activa del constructor (Columna izquierda)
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

  const [activeBlockId, setActiveBlockId] = useState(''); // Bloque destino al pulsar "+"
  const [dropBlockId, setDropBlockId] = useState('');     // Bloque resaltado al arrastrar
  const [dropExId, setDropExId] = useState('');           // Ejercicio resaltado al arrastrar
  const [arrastre, setArrastre] = useState(null);         // Qué se está arrastrando
  const [formError, setFormError] = useState('');
  // Plegadas por defecto: la mayoría de series no llevan notas, y tenerlas
  // siempre abiertas era lo que hacía cada fila de ejercicio tan alta.
  const [expandedInstructions, setExpandedInstructions] = useState({});

  // Grupos y jugadores para las etiquetas del entrenamiento
  const [groupCatalog, setGroupCatalog] = useState({ groups: [], subgroups: [] });
  const [tagClients, setTagClients] = useState([]);
  const [showTagPicker, setShowTagPicker] = useState(false);

  useEffect(() => {
    loadGroupCatalog().then(setGroupCatalog).catch(err => console.error('Error cargando grupos', err));
    storage.getClients().then(setTagClients).catch(err => console.error('Error cargando clientes', err));
  }, []);

  // Carga inicial de datos
  async function loadLibraryData() {
    const dbExs = await storage.getExercises();
    const dbCats = await storage.getEntities(KEYS.EX_CATEGORIES);
    const dbSubs = await storage.getEntities(KEYS.EX_SUBCATEGORIES);

    setExercises(dbExs);
    setCategories(sortByName(dbCats));
    setSubcategories(sortByName(dbSubs));
  }

  useEffect(() => {
    loadLibraryData();

    if (editingWorkout) {
      const blocks = Array.isArray(editingWorkout.blocks)
        ? editingWorkout.blocks.map(normalizarBloque)
        : [];
      const loaded = {
        name: editingWorkout.name || '',
        description: editingWorkout.description || '',
        estimatedDurationMinutes: editingWorkout.estimatedDurationMinutes || 45,
        tags: getTagIds(editingWorkout),
        blocks
      };
      setWorkoutForm(loaded);
      setInitialSnapshot(JSON.stringify(loaded));
      if (blocks.length > 0) setActiveBlockId(blocks[0].id);
    } else {
      const primero = bloqueVacio(1);
      const empty = {
        name: '',
        description: '',
        estimatedDurationMinutes: 45,
        tags: { groupIds: [], subgroupIds: [], clientIds: [] },
        blocks: [primero]
      };
      setWorkoutForm(empty);
      setInitialSnapshot(JSON.stringify(empty));
      setActiveBlockId(primero.id);
    }
  }, [editingWorkout]);

  // --- CRUD Bloques ---
  const handleAddBlock = () => {
    const nuevo = bloqueVacio(workoutForm.blocks.length + 1);
    setWorkoutForm(prev => ({ ...prev, blocks: [...prev.blocks, nuevo] }));
    setActiveBlockId(nuevo.id);
  };

  const handleUpdateBlockField = (blockId, field, value) => {
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => b.id === blockId ? { ...b, [field]: value } : b)
    }));
  };

  const handleDeleteBlock = (blockId) => {
    setWorkoutForm(prev => {
      const reordered = prev.blocks
        .filter(b => b.id !== blockId)
        .map((b, idx) => ({ ...b, order: idx + 1 }));
      return { ...prev, blocks: reordered };
    });
    if (activeBlockId === blockId) {
      setActiveBlockId(workoutForm.blocks.find(b => b.id !== blockId)?.id || '');
    }
  };

  const handleDuplicateBlock = (block) => {
    const copia = {
      ...JSON.parse(JSON.stringify(block)),
      id: generateUUID(),
      name: `${block.name} (copia)`,
      order: workoutForm.blocks.length + 1,
      exercises: block.exercises.map((ex, idx) => ({ ...ex, id: generateUUID(), order: idx + 1 }))
    };
    setWorkoutForm(prev => ({ ...prev, blocks: [...prev.blocks, copia] }));
  };

  const handleMoveBlock = (index, direction) => {
    const newBlocks = [...workoutForm.blocks];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= newBlocks.length) return;

    [newBlocks[index], newBlocks[targetIndex]] = [newBlocks[targetIndex], newBlocks[index]];
    setWorkoutForm(prev => ({
      ...prev,
      blocks: newBlocks.map((b, idx) => ({ ...b, order: idx + 1 }))
    }));
  };

  // --- CRUD Ejercicios del bloque ---
  const anadirEjercicio = (exercise, blockId) => {
    const destino = blockId || activeBlockId;
    if (!destino) {
      setFormError('Añade un bloque antes de meter ejercicios.');
      return;
    }

    const block = workoutForm.blocks.find(b => b.id === destino);
    if (!block) return;

    const nuevo = {
      id: generateUUID(),
      exerciseId: exercise.id,
      order: block.exercises.length + 1,
      plannedReps: '10',
      loadValue: null,
      restSeconds: 90,
      instructions: ''
    };

    setFormError('');
    setActiveBlockId(destino);
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => (
        b.id === destino ? { ...b, exercises: [...b.exercises, nuevo] } : b
      ))
    }));
  };

  // --- Arrastrar y soltar ---
  // Tres gestos distintos comparten el mismo mecanismo, distinguidos por el
  // tipo de arrastre guardado en `arrastre`: traer un ejercicio de la
  // biblioteca, reordenar bloques y reordenar ejercicios dentro de un bloque.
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

  const handleDragStartExercise = (e, blockId, exId) => {
    e.stopPropagation();
    setArrastre({ tipo: 'ejercicio', blockId, exId });
    e.dataTransfer.setData('text/plain', exId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
    setArrastre(null);
    setDropBlockId('');
    setDropExId('');
  };

  const handleDragOverBlock = (e, blockId) => {
    if (!arrastre) return;
    e.preventDefault();

    if (arrastre.tipo === 'bloque') {
      e.dataTransfer.dropEffect = 'move';
      if (arrastre.blockId !== blockId) reordenarBloques(arrastre.blockId, blockId);
      return;
    }
    // Un ejercicio solo se puede soltar en un bloque; la biblioteca, también.
    e.dataTransfer.dropEffect = arrastre.tipo === 'biblioteca' ? 'copy' : 'move';
    if (dropBlockId !== blockId) setDropBlockId(blockId);
  };

  const handleDropOnBlock = (e, blockId) => {
    e.preventDefault();
    e.stopPropagation();

    if (arrastre?.tipo === 'biblioteca') {
      const exercise = exercises.find(x => String(x.id) === String(arrastre.exerciseId));
      if (exercise) anadirEjercicio(exercise, blockId);
    } else if (arrastre?.tipo === 'ejercicio' && arrastre.blockId !== blockId) {
      // Soltar sobre otro bloque mueve el ejercicio al final de ese bloque.
      moverEjercicioAOtroBloque(arrastre.blockId, arrastre.exId, blockId);
    }
    handleDragEnd();
  };

  // Reordena en vivo mientras se arrastra, para ver dónde va a caer.
  const reordenarBloques = (origenId, destinoId) => {
    setWorkoutForm(prev => {
      const desde = prev.blocks.findIndex(b => b.id === origenId);
      const hasta = prev.blocks.findIndex(b => b.id === destinoId);
      if (desde < 0 || hasta < 0 || desde === hasta) return prev;

      const blocks = [...prev.blocks];
      const [movido] = blocks.splice(desde, 1);
      blocks.splice(hasta, 0, movido);
      return { ...prev, blocks: blocks.map((b, i) => ({ ...b, order: i + 1 })) };
    });
  };

  const reordenarEjercicios = (blockId, origenExId, destinoExId) => {
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => {
        if (b.id !== blockId) return b;
        const desde = b.exercises.findIndex(e => e.id === origenExId);
        const hasta = b.exercises.findIndex(e => e.id === destinoExId);
        if (desde < 0 || hasta < 0 || desde === hasta) return b;

        const exercises = [...b.exercises];
        const [movido] = exercises.splice(desde, 1);
        exercises.splice(hasta, 0, movido);
        return { ...b, exercises: exercises.map((e, i) => ({ ...e, order: i + 1 })) };
      })
    }));
  };

  const moverEjercicioAOtroBloque = (origenBlockId, exId, destinoBlockId) => {
    setWorkoutForm(prev => {
      const origen = prev.blocks.find(b => b.id === origenBlockId);
      const movido = origen?.exercises.find(e => e.id === exId);
      if (!movido) return prev;

      return {
        ...prev,
        blocks: prev.blocks.map(b => {
          if (b.id === origenBlockId) {
            return { ...b, exercises: b.exercises.filter(e => e.id !== exId).map((e, i) => ({ ...e, order: i + 1 })) };
          }
          if (b.id === destinoBlockId) {
            return { ...b, exercises: [...b.exercises, { ...movido, order: b.exercises.length + 1 }] };
          }
          return b;
        })
      };
    });
  };

  const handleDragOverExercise = (e, blockId, exId) => {
    if (arrastre?.tipo !== 'ejercicio') return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';

    if (arrastre.blockId === blockId && arrastre.exId !== exId) {
      reordenarEjercicios(blockId, arrastre.exId, exId);
    } else if (arrastre.blockId !== blockId && dropExId !== exId) {
      setDropExId(exId);
    }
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
      blocks: prev.blocks.map(b => {
        if (b.id !== blockId) return b;
        const reordered = b.exercises
          .filter(e => e.id !== exId)
          .map((e, idx) => ({ ...e, order: idx + 1 }));
        return { ...b, exercises: reordered };
      })
    }));
  };

  const handleDuplicateExercise = (blockId, ex) => {
    const block = workoutForm.blocks.find(b => b.id === blockId);
    if (!block) return;

    const copia = { ...JSON.parse(JSON.stringify(ex)), id: generateUUID(), order: block.exercises.length + 1 };
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => b.id === blockId ? { ...b, exercises: [...b.exercises, copia] } : b)
    }));
  };

  const handleMoveExercise = (blockId, index, direction) => {
    setWorkoutForm(prev => ({
      ...prev,
      blocks: prev.blocks.map(b => {
        if (b.id !== blockId) return b;
        const newExs = [...b.exercises];
        const targetIndex = index + direction;
        if (targetIndex < 0 || targetIndex >= newExs.length) return b;

        [newExs[index], newExs[targetIndex]] = [newExs[targetIndex], newExs[index]];
        return { ...b, exercises: newExs.map((e, idx) => ({ ...e, order: idx + 1 })) };
      })
    }));
  };

  // --- Guardar Sesión ---
  async function handleSaveWorkout(e) {
    e.preventDefault();
    setFormError('');

    const trimmedName = workoutForm.name.trim();
    if (!trimmedName) {
      setFormError('El nombre del entrenamiento es obligatorio.');
      return;
    }
    if (workoutForm.blocks.length === 0) {
      setFormError('Debes añadir al menos un bloque a la sesión.');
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
      blocks: workoutForm.blocks
    };

    if (editingWorkout) {
      payload.id = editingWorkout.id;
      payload.createdAt = editingWorkout.createdAt;
    }

    try {
      const saved = await storage.saveWorkout(payload);
      toast.success('Entrenamiento guardado');
      if (onSave) onSave(saved);
      onClose();
    } catch (err) {
      setFormError(err.message || 'No se pudo guardar el entrenamiento.');
    }
  }

  // --- Filtrado Biblioteca lateral derecha ---
  const filteredLibrary = useMemo(() => {
    let result = exercises;

    if (selectedCatFilter !== 'Todas') {
      result = result.filter(ex => getExerciseCategoryIds(ex).includes(String(selectedCatFilter)));
    }
    if (selectedSubcatFilter !== 'Todas') {
      result = result.filter(ex => getExerciseSubcategoryIds(ex).includes(String(selectedSubcatFilter)));
    }
    if (search.trim()) {
      const query = stripAccents(search);
      result = result.filter(ex => stripAccents(ex.name).includes(query));
    }

    const sorted = [...result];
    if (librarySort === 'recent') {
      sorted.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    } else {
      sorted.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));
    }
    return sorted;
  }, [exercises, selectedCatFilter, selectedSubcatFilter, search, librarySort]);

  const totalEjercicios = workoutForm.blocks.reduce((n, b) => n + b.exercises.length, 0);

  // Resumen de las etiquetas del entrenamiento (los que ya no existen se omiten)
  const tagNames = [
    ...[...workoutForm.tags.groupIds, ...workoutForm.tags.subgroupIds].map(id => ({
      key: id,
      name: groupDisplayName(id, groupCatalog.groups, groupCatalog.subgroups),
      isClient: false
    })),
    ...workoutForm.tags.clientIds.map(id => {
      const c = tagClients.find(cl => String(cl.id) === id);
      return { key: id, name: c ? `${c.firstName} ${c.lastName}` : null, isClient: true };
    })
  ].filter(t => t.name);

  return (
    <div className="wb__container">
      {/* Barra superior de acciones */}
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

      <div className="wb__grid">

        {/* ══ COLUMNA IZQUIERDA: CABECERA Y BLOQUES ════════════ */}
        <div className="wb__col wb__col--left">

          {/* Cabecera compacta: lo importante son los bloques, no este formulario */}
          <div className="wb__meta">
            <div className="wb__meta-field wb__meta-field--name">
              <label className="wb__meta-label" htmlFor="wb-name">Nombre *</label>
              <input
                id="wb-name"
                type="text"
                className="wb__meta-input"
                placeholder="ej. Fuerza - Tren inferior"
                value={workoutForm.name}
                onChange={e => { setWorkoutForm(w => ({ ...w, name: e.target.value })); setFormError(''); }}
                required
              />
            </div>

            <div className="wb__meta-field wb__meta-field--duration">
              <label className="wb__meta-label" htmlFor="wb-duration">Min.</label>
              <input
                id="wb-duration"
                type="number"
                min="5"
                className="wb__meta-input"
                value={workoutForm.estimatedDurationMinutes}
                onChange={e => setWorkoutForm(w => ({ ...w, estimatedDurationMinutes: e.target.value }))}
              />
            </div>

            <div className="wb__meta-field wb__meta-field--goal">
              <label className="wb__meta-label" htmlFor="wb-goal">Objetivo</label>
              <input
                id="wb-goal"
                type="text"
                className="wb__meta-input"
                placeholder="Enfoque o indicaciones generales..."
                value={workoutForm.description}
                onChange={e => setWorkoutForm(w => ({ ...w, description: e.target.value }))}
              />
            </div>
          </div>

          {/* Etiquetas: grupos, subgrupos o jugadores para tener los
              entrenamientos ordenados. No es una asignación: no aparece en el
              calendario ni le llega a nadie. */}
          <div className="wb__tags">
            <button
              type="button"
              className="wb__tags-toggle"
              onClick={() => setShowTagPicker(v => !v)}
              aria-expanded={showTagPicker}
            >
              <span className="wb__meta-label">Etiquetas</span>
              {tagNames.length === 0 ? (
                <span className="wb__tags-empty">Sin etiquetas — pulsa para añadir grupos o jugadores</span>
              ) : (
                <span className="gp__chips">
                  {tagNames.map(t => (
                    <span key={t.key} className={`gp__chip ${t.isClient ? 'gp__chip--client' : ''}`}>{t.name}</span>
                  ))}
                </span>
              )}
              <span className={`wb__instructions-chevron ${showTagPicker ? 'wb__instructions-chevron--open' : ''}`}>▾</span>
            </button>
            {showTagPicker && (
              <div className="wb__tags-picker">
                <GroupPicker
                  groups={groupCatalog.groups}
                  subgroups={groupCatalog.subgroups}
                  clients={tagClients}
                  value={workoutForm.tags}
                  onChange={tags => setWorkoutForm(w => ({ ...w, tags }))}
                />
              </div>
            )}
          </div>

          {formError && <p className="wb__error">{formError}</p>}

          {/* ══ BLOQUES ══ */}
          <div className="wb__blocks-head">
            <h3 className="wb__section-title">Bloques</h3>
            <button type="button" className="el__btn el__btn--ghost wb__add-block-btn" onClick={handleAddBlock}>
              + Añadir bloque
            </button>
          </div>

          <div className="wb__blocks-container">
            {workoutForm.blocks.map((block, bIdx) => (
              <div
                key={block.id}
                className={
                  'wb__block-card wb__block-card--workout' +
                  (activeBlockId === block.id ? ' wb__block-card--active' : '') +
                  (dropBlockId === block.id ? ' wb__block-card--drop' : '') +
                  (arrastre?.tipo === 'bloque' && arrastre.blockId === block.id ? ' wb__block-card--dragging' : '')
                }
                onClick={() => setActiveBlockId(block.id)}
                onDragOver={e => handleDragOverBlock(e, block.id)}
                onDragLeave={() => setDropBlockId('')}
                onDrop={e => handleDropOnBlock(e, block.id)}
              >
                {/* Cabecera del bloque: nombre y series */}
                <div className="wb__block-header">
                  {/* El asa es lo único arrastrable: así los campos de dentro
                      se siguen pudiendo seleccionar con el ratón. */}
                  <span
                    className="wb__drag-handle"
                    draggable
                    onDragStart={e => handleDragStartBlock(e, block.id)}
                    onDragEnd={handleDragEnd}
                    title="Arrastra para reordenar el bloque"
                    aria-label="Reordenar bloque"
                  >
                    ⠿
                  </span>
                  <span className="wb__block-order">#{block.order}</span>
                  <input
                    type="text"
                    className="wb__block-title-input"
                    value={block.name}
                    onChange={e => handleUpdateBlockField(block.id, 'name', e.target.value)}
                    placeholder="Nombre del bloque..."
                  />

                  <label className="wb__block-rounds">
                    <span>Series</span>
                    <input
                      type="number"
                      min="1"
                      value={block.rounds}
                      onChange={e => handleUpdateBlockField(block.id, 'rounds', Number(e.target.value) || 1)}
                    />
                  </label>

                  <div className="wb__block-header-actions">
                    <button type="button" className="wb__icon-btn" onClick={() => handleMoveBlock(bIdx, -1)} disabled={bIdx === 0} title="Subir bloque">▲</button>
                    <button type="button" className="wb__icon-btn" onClick={() => handleMoveBlock(bIdx, 1)} disabled={bIdx === workoutForm.blocks.length - 1} title="Bajar bloque">▼</button>
                    <button type="button" className="wb__icon-btn" onClick={() => handleDuplicateBlock(block)} title="Duplicar bloque">⧉</button>
                    <button type="button" className="wb__icon-btn wb__icon-btn--danger" onClick={() => handleDeleteBlock(block.id)} title="Eliminar bloque">✕</button>
                  </div>
                </div>

                {/* Ejercicios dentro del bloque */}
                <div className="wb__block-exercises-list">
                  {block.exercises.length === 0 ? (
                    <p className="wb__empty-hint">
                      Arrastra un ejercicio aquí, o pulsa el <strong>+</strong> de la biblioteca.
                    </p>
                  ) : (
                    block.exercises.map((ex, exIdx) => {
                      // Si el ejercicio se borró del catálogo (ahora se
                      // puede, aunque esté en uso), esta búsqueda no
                      // encuentra nada. Antes eso hacía desaparecer la fila
                      // en silencio, dejando un hueco "fantasma" que seguía
                      // contando en el orden — el siguiente ejercicio
                      // añadido se numeraba de más sin que se viera por qué.
                      // Ahora se enseña, marcado como roto, para poder
                      // quitarlo y que la numeración cuadre.
                      const original = exercises.find(e => e.id === ex.exerciseId);
                      const isOrphan = !original;

                      return (
                        <div
                          key={ex.id}
                          className={
                            'wb__exercise-row' +
                            (isOrphan ? ' wb__exercise-row--orphan' : '') +
                            (arrastre?.tipo === 'ejercicio' && arrastre.exId === ex.id ? ' wb__exercise-row--dragging' : '') +
                            (dropExId === ex.id ? ' wb__exercise-row--drop' : '')
                          }
                          onClick={e => e.stopPropagation()}
                          onDragOver={e => handleDragOverExercise(e, block.id, ex.id)}
                        >
                          {/* Todo en una sola línea: imagen, nombre, campos y
                              acciones, para ver el bloque entero de un vistazo. */}
                          <div className="wb__exercise-row-header">
                            <span
                              className="wb__drag-handle"
                              draggable
                              onDragStart={e => handleDragStartExercise(e, block.id, ex.id)}
                              onDragEnd={handleDragEnd}
                              title="Arrastra para reordenar el ejercicio"
                              aria-label="Reordenar ejercicio"
                            >
                              ⠿
                            </span>
                            {!isOrphan && (
                              <button type="button" className="wb__exercise-open" onClick={() => setPreviewEx(original)} title="Ver vídeo del ejercicio">
                                <ExerciseThumb image={original.image} videoUrl={original.videoUrl} name={original.name} />
                              </button>
                            )}
                            <strong
                              className={`wb__exercise-name ${isOrphan ? '' : 'wb__exercise-name--link'}`}
                              onClick={isOrphan ? undefined : () => setPreviewEx(original)}
                              title={isOrphan ? undefined : 'Ver vídeo del ejercicio'}
                            >
                              {isOrphan ? '⚠️ Ejercicio eliminado del catálogo' : original.name}
                            </strong>

                            {!isOrphan && (
                              <div className="wb__exercise-fields">
                                <div className="wb__field wb__field--reps">
                                  <label className="wb__field-label">Reps</label>
                                  <input
                                    type="text"
                                    className="wb__field-input"
                                    value={ex.plannedReps}
                                    onChange={e => handleUpdateExerciseField(block.id, ex.id, 'plannedReps', e.target.value)}
                                  />
                                </div>

                                <div className="wb__field wb__field--load">
                                  <label className="wb__field-label">Carga (kg)</label>
                                  <input
                                    type="number"
                                    className="wb__field-input"
                                    placeholder="—"
                                    value={ex.loadValue ?? ''}
                                    onChange={e => handleUpdateExerciseField(block.id, ex.id, 'loadValue', e.target.value ? Number(e.target.value) : null)}
                                  />
                                </div>

                                <div className="wb__field wb__field--rest">
                                  <label className="wb__field-label">Desc. (s)</label>
                                  <input
                                    type="number"
                                    min="0"
                                    className="wb__field-input"
                                    value={ex.restSeconds}
                                    onChange={e => handleUpdateExerciseField(block.id, ex.id, 'restSeconds', Number(e.target.value) || 0)}
                                  />
                                </div>

                                {/* Solo despliega el textarea quien lo
                                    necesita, así la fila se queda pequeña. */}
                                <div className="wb__field wb__field--notes">
                                  <label className="wb__field-label">Instrucciones</label>
                                  <button
                                    type="button"
                                    className={`wb__instructions-toggle ${ex.instructions ? 'wb__instructions-toggle--filled' : ''}`}
                                    onClick={() => toggleInstructions(ex.id)}
                                    aria-expanded={!!expandedInstructions[ex.id]}
                                  >
                                    <span>{ex.instructions ? 'Con notas' : 'Sin notas'}</span>
                                    <span className={`wb__instructions-chevron ${expandedInstructions[ex.id] ? 'wb__instructions-chevron--open' : ''}`}>▾</span>
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="wb__block-header-actions">
                              <button type="button" className="wb__icon-btn" onClick={() => handleMoveExercise(block.id, exIdx, -1)} disabled={exIdx === 0} title="Subir">▲</button>
                              <button type="button" className="wb__icon-btn" onClick={() => handleMoveExercise(block.id, exIdx, 1)} disabled={exIdx === block.exercises.length - 1} title="Bajar">▼</button>
                              <button type="button" className="wb__icon-btn" onClick={() => handleDuplicateExercise(block.id, ex)} title="Duplicar">⧉</button>
                              <button type="button" className="wb__icon-btn wb__icon-btn--danger" onClick={() => handleDeleteExerciseFromBlock(block.id, ex.id)} title="Quitar">✕</button>
                            </div>
                          </div>

                          {isOrphan ? (
                            <p className="wb__orphan-hint">
                              El ejercicio original ya no está en la biblioteca. Quítalo con el ✕ de arriba
                              y añade uno nuevo desde la biblioteca de la derecha si hace falta.
                            </p>
                          ) : expandedInstructions[ex.id] && (
                            /* Lo que leerá el cliente al abrir el entrenamiento */
                            <div className="wb__field wb__instructions">
                              <textarea
                                className="wb__field-input wb__field-input--area"
                                rows="2"
                                placeholder="Lo que verá el cliente: técnica, tempo, sensaciones, avisos..."
                                value={ex.instructions}
                                onChange={e => handleUpdateExerciseField(block.id, ex.id, 'instructions', e.target.value)}
                                autoFocus
                              />
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ══ COLUMNA DERECHA: BIBLIOTECA DE EJERCICIOS ═════════ */}
        <div className="wb__col wb__col--right">
          <div className="wb__library-head">
            <h2 className="wb__section-title">Biblioteca</h2>
            <div className="wb__library-head-actions">
              <button className="el__btn el__btn--ghost wb__small-btn" onClick={() => setShowCatalogModal(true)}>
                Catálogos
              </button>
              <button className="el__btn el__btn--primary wb__small-btn" onClick={() => setShowFormModal(true)}>
                + Crear
              </button>
            </div>
          </div>

          <div className="wb__library-filters">
            <input
              type="text"
              className="wb__field-input"
              placeholder="Buscar ejercicio..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />

            <div className="wb__field-pair">
              <select className="wb__field-input" value={selectedCatFilter} onChange={e => { setSelectedCatFilter(e.target.value); setSelectedSubcatFilter('Todas'); }}>
                <option value="Todas">Categoría: todas</option>
                {categories.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>

              <select className="wb__field-input" value={selectedSubcatFilter} onChange={e => setSelectedSubcatFilter(e.target.value)}>
                <option value="Todas">Subcat.: todas</option>
                {subcategories
                  .filter(s => selectedCatFilter === 'Todas' || String(s.categoryId) === String(selectedCatFilter))
                  .map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))
                }
              </select>
            </div>

            <select className="wb__field-input" value={librarySort} onChange={e => setLibrarySort(e.target.value)} aria-label="Ordenar ejercicios">
              <option value="name">Orden: alfabético (A-Z)</option>
              <option value="recent">Orden: añadidos recientemente</option>
            </select>
          </div>

          <div className="wb__library-list">
            {filteredLibrary.length === 0 && (
              <p className="wb__empty-hint">No hay ejercicios que encajen con el filtro.</p>
            )}

            {filteredLibrary.map(ex => (
              <div
                key={ex.id}
                className="wb__library-item"
                draggable
                onDragStart={e => handleDragStartLibrary(e, ex)}
                onDragEnd={handleDragEnd}
                onClick={() => setPreviewEx(ex)}
                title="Pulsa para ver el vídeo; arrástralo a un bloque o pulsa + para añadirlo"
              >
                <ExerciseThumb image={ex.image} videoUrl={ex.videoUrl} name={ex.name} className="wb__library-thumb" />
                <div className="wb__library-item-info">
                  <span className="wb__library-item-name">
                    {ex.name}
                    {ex.favorite && <span className="wb__library-item-fav">★</span>}
                  </span>
                  <span className="wb__library-item-cat">
                    {getExerciseCategoryNames(ex, categories).join(', ') || 'Sin categoría'}
                  </span>
                </div>

                <div className="wb__library-item-actions">
                  <button type="button" className="wb__add-btn" onClick={e => { e.stopPropagation(); anadirEjercicio(ex); }} title="Añadir al bloque activo">+</button>
                </div>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* ══ MODAL DE FICHA PREVIEW EJERCICIO ══════════════════
          Se abre al pulsar un ejercicio (en la biblioteca o en un bloque). Si
          tiene vídeo de YouTube se reproduce aquí mismo, sin salir de la web. */}
      {previewEx && (
        <div className="el__modal-overlay" role="dialog" aria-modal="true" {...overlayCloseProps(() => setPreviewEx(null))}>
          <div className="el__modal" style={{ maxWidth: '720px' }} onClick={e => e.stopPropagation()}>
            <div className="el__modal-header">
              <h2 className="el__modal-title">{previewEx.name}</h2>
              <button className="el__modal-close" onClick={() => setPreviewEx(null)}>✕</button>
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
              {previewEx.technicalInstructions && <p style={{ marginTop: '8px' }}><strong>Instrucciones Técnicas:</strong> {previewEx.technicalInstructions}</p>}
              {previewEx.videoUrl && !getYouTubeEmbedUrl(previewEx.videoUrl) && (
                <p style={{ marginTop: '8px' }}>
                  <a href={previewEx.videoUrl} target="_blank" rel="noopener noreferrer">Ver vídeo</a>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL DE FORMULARIO DE EJERCICIO ══════════════════ */}
      {showFormModal && (
        <ExerciseFormModal
          editingEx={null}
          onClose={() => setShowFormModal(false)}
          onSave={loadLibraryData}
        />
      )}

      {/* ══ MODAL DE CATÁLOGOS CONTEXTUAL ═════════════════════ */}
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
