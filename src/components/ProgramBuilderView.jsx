import { useState, useEffect, useMemo, useRef } from 'react';
import { DndContext, DragOverlay, useSensor, useSensors, MeasuringStrategy, useDroppable, pointerWithin, closestCenter } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useUnsavedChangesGuard } from '../utils/unsavedChanges';
import { storage, KEYS } from '../services/storage';
import { toast } from '../utils/toast';
import { X, Save, GripVertical } from 'lucide-react';
import PageHeader from './ui/PageHeader';
import SegmentedControl from './ui/SegmentedControl';
import FilterSelect from './ui/FilterSelect';
import TagSelector from './builder/TagSelector';
import { FieldSafeMouseSensor, FieldSafeTouchSensor, MOUSE_OPTIONS, TOUCH_OPTIONS, sortTransition, LibraryDraggable } from './builder/dnd';
import { SESSION_KINDS, sessionKind } from '../utils/blockTypes';
import { loadGroupCatalog } from '../utils/clientGroups';
import { useMediaQuery } from '../hooks/useMediaQuery';
import './builder/Builder.css';

function stripAccents(str) {
  if (!str) return '';
  return str.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

const DAY_NAMES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const DAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function diaVacio(dayOffset) {
  return { dayOffset, restDay: true, workoutId: null, workoutVersion: 1, notes: '' };
}

function semanaVacia(numero) {
  return {
    weekNumber: numero,
    name: `Semana ${numero}`,
    phase: '',
    objectives: '',
    notes: '',
    days: Array.from({ length: 7 }, (_, i) => diaVacio(i))
  };
}


// Copia la semana 1 (qué sesión va cada día) a todas las demás: es lo que hace el modo fácil.
function repetirSemanaUno(weeks) {
  if (weeks.length < 2) return weeks;
  const base = weeks[0].days;
  return weeks.map((w, i) => i === 0 ? w : {
    ...w,
    days: w.days.map((d, k) => ({
      ...d,
      restDay: base[k].restDay,
      workoutId: base[k].workoutId,
      workoutVersion: base[k].workoutVersion || 1
    }))
  });
}

function sameDayPlan(a, b) {
  return a.restDay === b.restDay && String(a.workoutId || '') === String(b.workoutId || '');
}

/* Destino al arrastrar: lo que hay bajo el puntero (día o pestaña de semana);
   si no hay nada, el día más cercano, para que el hueco no desaparezca. */
function programCollision(args) {
  const hit = pointerWithin(args);
  if (hit.length > 0) {
    const tab = hit.find(h => String(h.id).startsWith('week:'));
    const day = hit.find(h => String(h.id).startsWith('day:'));
    return [day || tab || hit[0]];
  }
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter(c => String(c.id).startsWith('day:'))
  });
}

// Pestaña de semana: también acepta soltar una sesión encima (la lleva a esa semana).
function WeekTab({ idx, active, hasSessions, canDrop, onClick }) {
  const { setNodeRef, isOver } = useDroppable({ id: `week:${idx}`, disabled: !canDrop });
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`wb__week-tab ${active ? 'wb__week-tab--active' : ''} ${isOver ? 'pb__tab--over' : ''}`}
      onClick={onClick}
    >
      S{idx + 1}
      {hasSessions && <span className="wb__week-tab-dot" />}
    </button>
  );
}

// Fila de día ordenable: la tarjeta sigue al puntero y los demás días se apartan.
function DayRow({ id, reduceMotion, sortable, children }) {
  const s = useSortable({
    id,
    animateLayoutChanges: () => !reduceMotion,
    transition: sortTransition(reduceMotion),
    disabled: !sortable
  });
  const style = { transform: CSS.Translate.toString(s.transform), transition: s.transition || undefined };
  return children({ setNodeRef: s.setNodeRef, listeners: s.listeners, isDragging: s.isDragging, isOver: s.isOver, style });
}

export default function ProgramBuilderView({
  editingProgram = null,
  onClose,
  onSave
}) {
  const [workouts, setWorkouts] = useState([]);
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [sortBy, setSortBy] = useState('recent');

  // Formulario del Programa
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [weeks, setWeeksRaw] = useState([]);
  const [tags, setTags] = useState([]);
  const [groupCatalog, setGroupCatalog] = useState({ groups: [], subgroups: [] });
  const [clients, setClients] = useState([]);
  // 'normal': cualquier sesión cualquier día. 'easy': una sesión por día de la
  // semana, repetida en todas las semanas.
  const [mode, setMode] = useState('normal');
  const modeRef = useRef('normal');
  const setWeeks = (updater) => setWeeksRaw(prev => {
    const next = typeof updater === 'function' ? updater(prev) : updater;
    return modeRef.current === 'easy' ? repetirSemanaUno(next) : next;
  });
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const sensors = useSensors(
    useSensor(FieldSafeMouseSensor, MOUSE_OPTIONS),
    useSensor(FieldSafeTouchSensor, TOUCH_OPTIONS)
  );
  const [dragInfo, setDragInfo] = useState(null);

  const [activeWeekIdx, setActiveWeekIdx] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  // Copia del programa tal como se cargó al abrir el editor: si lo actual es
  // distinto, hay cambios sin guardar y se avisa antes de salir.
  const [initialSnapshot, setInitialSnapshot] = useState(null);
  const isDirty = initialSnapshot !== null
    && JSON.stringify({ name, description, tags, weeks }) !== initialSnapshot;
  const confirmLeave = useUnsavedChangesGuard(
    isDirty,
    'Tienes cambios sin guardar en este programa. ¿Salir y descartarlos?'
  );
  const handleExit = () => {
    if (confirmLeave()) onClose();
  };

  // Selector de día que abre el botón "+" de cada rutina de la biblioteca
  const [dayPickerFor, setDayPickerFor] = useState(null);

  async function loadData() {
    setWorkouts(await storage.getWorkouts());
  }

  useEffect(() => {
    loadData();
    loadGroupCatalog().then(setGroupCatalog).catch(err => console.error('Error cargando grupos', err));
    storage.getClients().then(setClients).catch(err => console.error('Error cargando clientes', err));

    if (editingProgram) {
      setName(editingProgram.name || '');
      setDescription(editingProgram.description || '');
      setTags(Array.isArray(editingProgram.tags) ? editingProgram.tags : []);

      const mappedWeeks = (editingProgram.weeks || []).map(w => {
        const days = Array.from({ length: 7 }, (_, i) => {
          const existing = (w.days || []).find(d => Number(d.dayOffset) === i);
          return existing ? {
            dayOffset: i,
            restDay: !!existing.restDay,
            workoutId: existing.workoutId,
            workoutVersion: existing.workoutVersion || 1,
            notes: existing.notes || ''
          } : diaVacio(i);
        });
        return {
          weekNumber: w.weekNumber,
          name: w.name || `Semana ${w.weekNumber}`,
          phase: w.phase || '',
          objectives: w.objectives || '',
          notes: w.notes || '',
          days
        };
      });
      const loadedWeeks = mappedWeeks.length > 0 ? mappedWeeks : [semanaVacia(1)];
      setWeeksRaw(loadedWeeks);
      setActiveWeekIdx(0);
      // Un borrador generado desde sesiones cuenta como "con cambios" hasta guardarlo.
      setInitialSnapshot(!editingProgram.id ? '' : JSON.stringify({
        name: editingProgram.name || '',
        description: editingProgram.description || '',
        tags: Array.isArray(editingProgram.tags) ? editingProgram.tags : [],
        weeks: loadedWeeks
      }));
    } else {
      const emptyWeeks = [semanaVacia(1)];
      setName('');
      setDescription('');
      setWeeksRaw(emptyWeeks);
      setTags([]);
      setActiveWeekIdx(0);
      setInitialSnapshot(JSON.stringify({ name: '', description: '', tags: [], weeks: emptyWeeks }));
    }
  }, [editingProgram]);

  // --- Sumar / restar semanas ---
  const handleAddWeek = () => {
    setWeeks(prev => {
      const next = [...prev, semanaVacia(prev.length + 1)];
      setActiveWeekIdx(modeRef.current === 'easy' ? 0 : next.length - 1);
      return next;
    });
  };

  const handleRemoveWeek = (idx) => {
    setWeeks(prev => {
      if (prev.length <= 1) return prev;
      const next = prev
        .filter((_, i) => i !== idx)
        .map((w, i) => ({ ...w, weekNumber: i + 1, name: w.name === `Semana ${w.weekNumber}` ? `Semana ${i + 1}` : w.name }));
      return next;
    });
    setActiveWeekIdx(idx0 => modeRef.current === 'easy' ? 0 : Math.max(0, Math.min(idx0, idx - 1)));
  };

  // --- Campos de semana y día ---
  const handleUpdateWeekField = (weekIdx, field, value) => {
    setWeeks(prev => prev.map((w, idx) => idx === weekIdx ? { ...w, [field]: value } : w));
  };

  const handleUpdateDayField = (weekIdx, dayOffset, field, value) => {
    setWeeks(prev => prev.map((w, wIdx) => {
      if (wIdx !== weekIdx) return w;
      return { ...w, days: w.days.map(d => d.dayOffset === dayOffset ? { ...d, [field]: value } : d) };
    }));
  };

  const handleAddWorkoutToDay = (weekIdx, dayOffset, workoutId) => {
    setWeeks(prev => prev.map((w, wIdx) => {
      if (wIdx !== weekIdx) return w;
      return {
        ...w,
        days: w.days.map(d => d.dayOffset === dayOffset
          ? { ...d, restDay: false, workoutId: String(workoutId), workoutVersion: 1 }
          : d)
      };
    }));
  };

  const handleClearDay = (weekIdx, dayOffset) => {
    setWeeks(prev => prev.map((w, wIdx) => {
      if (wIdx !== weekIdx) return w;
      return { ...w, days: w.days.map(d => d.dayOffset === dayOffset ? diaVacio(dayOffset) : d) };
    }));
  };

  const handleDuplicateWeek = (srcWeekIdx) => {
    const targetStr = window.prompt(
      `Introduce el número de semana de destino (1 a ${weeks.length}) para duplicar la estructura de la Semana ${srcWeekIdx + 1}:`
    );
    if (!targetStr) return;
    const targetIdx = Number(targetStr) - 1;

    if (isNaN(targetIdx) || targetIdx < 0 || targetIdx >= weeks.length) {
      toast.error("Número de semana de destino inválido.");
      return;
    }
    if (srcWeekIdx === targetIdx) {
      toast.error("No puedes duplicar una semana sobre sí misma.");
      return;
    }

    const srcWeek = weeks[srcWeekIdx];
    const clonedDays = srcWeek.days.map(d => ({ ...d }));
    setWeeks(prev => prev.map((w, idx) => idx === targetIdx
      ? { ...w, phase: srcWeek.phase, objectives: srcWeek.objectives, notes: srcWeek.notes, days: clonedDays }
      : w));
  };

  // --- Modo normal / fácil ---
  const changeMode = (next) => {
    if (next === mode) return;
    if (next === 'easy') {
      const base = weeks[0];
      const differs = weeks.slice(1).some(w => w.days.some((d, k) => !sameDayPlan(d, base.days[k])));
      if (differs && !window.confirm('El modo fácil repite la semana 1 en todas las semanas. Las sesiones que hayas puesto distintas en las demás semanas se sustituirán. ¿Continuar?')) return;
      modeRef.current = 'easy';
      setActiveWeekIdx(0);
      setWeeksRaw(prev => repetirSemanaUno(prev));
    } else {
      // Al volver a normal se queda el programa generado, editable semana a semana.
      modeRef.current = 'normal';
    }
    setMode(next);
  };

  // --- Arrastrar y soltar (misma configuración que el creador de sesiones) ---
  const dayIdOf = (weekIdx, offset) => `day:${weekIdx}:${offset}`;
  const parseDay = (id) => {
    const [, w, d] = String(id).split(':');
    return { weekIdx: Number(w), offset: Number(d) };
  };
  const handleDragStart = ({ active }) => {
    document.body.classList.add('bld-dragging');
    const data = active.data.current || {};
    if (data.type === 'library') {
      setDragInfo({ name: data.name, sub: data.sub });
    } else {
      const { weekIdx, offset } = parseDay(active.id);
      const day = weeks[weekIdx]?.days[offset];
      const wo = workouts.find(x => x.id === day?.workoutId);
      setDragInfo({ name: wo?.name || 'Sesión', sub: `${DAY_NAMES[offset]} · S${weekIdx + 1}`, kind: wo });
    }
  };
  const endDrag = () => { document.body.classList.remove('bld-dragging'); setDragInfo(null); };
  const handleDragEnd = ({ active, over }) => {
    endDrag();
    if (!over) return;
    const data = active.data.current || {};
    const overId = String(over.id);
    const target = overId.startsWith('week:')
      ? { weekIdx: Number(overId.split(':')[1]), offset: data.type === 'library' ? null : parseDay(active.id).offset }
      : overId.startsWith('day:') ? parseDay(overId) : null;
    if (!target) return;

    if (data.type === 'library') {
      if (target.offset === null) return;
      handleAddWorkoutToDay(target.weekIdx, target.offset, data.workoutId);
      return;
    }

    const from = parseDay(active.id);
    if (from.weekIdx === target.weekIdx) {
      if (from.offset === target.offset) return;
      // Dentro de la semana: la sesión se coloca donde se suelta y los días de en medio se desplazan.
      setWeeks(prev => prev.map((w, i) => {
        if (i !== from.weekIdx) return w;
        const moved = arrayMove(w.days, from.offset, target.offset).map((d, k) => ({ ...d, dayOffset: k }));
        return { ...w, days: moved };
      }));
      return;
    }
    // A otra semana: ocupa el mismo día de esa semana y lo que había allí pasa al día de origen (intercambio).
    setWeeks(prev => prev.map((w, i) => {
      if (i !== from.weekIdx && i !== target.weekIdx) return w;
      const src = prev[from.weekIdx].days[from.offset];
      const dst = prev[target.weekIdx].days[target.offset];
      return {
        ...w,
        days: w.days.map(d => {
          if (i === target.weekIdx && d.dayOffset === target.offset) return { ...src, dayOffset: d.dayOffset };
          if (i === from.weekIdx && d.dayOffset === from.offset) return { ...dst, dayOffset: d.dayOffset };
          return d;
        })
      };
    }));
    setActiveWeekIdx(target.weekIdx);
  };

  // --- Botón "+" de la biblioteca: elegir a qué día de la semana va ---
  const handlePickDay = (dayOffset) => {
    if (dayPickerFor === null) return;
    handleAddWorkoutToDay(activeWeekIdx, dayOffset, dayPickerFor);
    setDayPickerFor(null);
  };

  // --- Guardar el Programa ---
  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg("El nombre del programa es obligatorio.");
      return;
    }

    const payload = {
      name: trimmedName,
      description: description.trim(),
      tags,
      durationWeeks: weeks.length,
      weeks: weeks.map(w => ({
        weekNumber: w.weekNumber,
        name: w.name,
        phase: w.phase,
        objectives: w.objectives,
        notes: w.notes,
        days: w.days.map(d => ({
          dayOffset: d.dayOffset,
          restDay: d.restDay,
          workoutId: d.workoutId,
          workoutVersion: d.workoutVersion,
          notes: d.notes
        }))
      }))
    };

    let propagate = false;
    // Un borrador generado desde sesiones llega sin id: se guarda como nuevo.
    if (editingProgram?.id) {
      payload.id = editingProgram.id;
      payload.createdAt = editingProgram.createdAt;

      const allAssigns = await storage.getProgramAssignments();
      const hasActive = allAssigns.some(a => a.programId === editingProgram.id && a.status === 'active');
      if (hasActive) {
        propagate = window.confirm(
          "Este programa cuenta con asignaciones activas. ¿Deseas propagar los cambios estructurales a las sesiones futuras no completadas de los deportistas?"
        );
      }
    }

    try {
      const saved = await storage.saveProgram(payload);
      toast.success('Programa guardado');

      if (editingProgram?.id && propagate) {
        const allAssignments = await storage.getProgramAssignments();
        const activeAssignments = allAssignments.filter(a => a.programId === saved.id && a.status === 'active');
        const workoutAssigns = await storage.getEntities(KEYS.WORKOUT_ASSIGNMENTS);

        for (const assign of activeAssignments) {
          let updatedAssigns = workoutAssigns.filter(wa =>
            !(wa.programAssignmentId === assign.id && wa.status === 'pending')
          );
          let assignIdCounter = updatedAssigns.reduce((max, a) => a.id > max ? a.id : max, 0);
          const start = new Date(assign.startDate);

          payload.weeks.forEach(week => {
            week.days.forEach(day => {
              if (!day.restDay && day.workoutId) {
                assignIdCounter++;
                const sessionDate = new Date(start);
                sessionDate.setDate(start.getDate() + (week.weekNumber - 1) * 7 + day.dayOffset);
                updatedAssigns.push({
                  id: assignIdCounter,
                  workoutId: day.workoutId,
                  workoutVersion: day.workoutVersion || 1,
                  clientId: assign.clientId,
                  groupId: assign.groupId || null,
                  scheduledAt: sessionDate.toISOString(),
                  status: 'pending',
                  programAssignmentId: assign.id,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString()
                });
              }
            });
          });

          await storage.updateAssignmentProgress(assign.id);
        }
      }

      if (onSave) onSave(saved);
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'No se pudo guardar el programa.');
    }
  };

  const filteredWorkouts = useMemo(() => {
    let result = workouts;
    if (search.trim()) {
      const query = stripAccents(search);
      result = result.filter(w => stripAccents(w.name).includes(query));
    }
    if (kindFilter !== 'all') {
      result = result.filter(w => sessionKind(w.blocks, w.kindOverride) === kindFilter);
    }
    const when = (w) => String(w.createdAt || w.updatedAt || '');
    return [...result].sort((a, b) => sortBy === 'az'
      ? String(a.name || '').localeCompare(String(b.name || ''), 'es', { sensitivity: 'base' })
      : when(b).localeCompare(when(a)));
  }, [workouts, search, kindFilter, sortBy]);

  const activeWeek = weeks[activeWeekIdx];
  const totalSesiones = weeks.reduce((n, w) => n + w.days.filter(d => !d.restDay && d.workoutId).length, 0);

  return (
    <div className="wb__container">
      <PageHeader
        className="ph--bar"
        title={editingProgram?.id ? 'Editar programa' : 'Nuevo programa'}
        subtitle={`${weeks.length} semana${weeks.length === 1 ? '' : 's'} · ${totalSesiones} ${totalSesiones === 1 ? 'sesión' : 'sesiones'}`}
        actions={
          <>
            <SegmentedControl
              ariaLabel="Modo del editor"
              value={mode}
              onChange={changeMode}
              options={[
                { value: 'normal', label: 'Normal', title: 'Cualquier sesión cualquier día; semanas editables una a una' },
                { value: 'easy', label: 'Fácil', title: 'Una sesión por día de la semana, repetida en todas las semanas' }
              ]}
            />
            <button type="button" className="ph__btn ph__btn--ghost" onClick={handleExit} title="Salir del editor">
              <X size={16} strokeWidth={2} aria-hidden="true" />
              <span className="ph__btn-label">Salir del editor</span>
            </button>
            <button type="button" className="ph__btn" onClick={handleSave}>
              <Save size={16} strokeWidth={2} aria-hidden="true" />
              Guardar programa
            </button>
          </>
        }
      />

      <DndContext
        sensors={sensors}
        collisionDetection={programCollision}
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={endDrag}
        accessibility={{ screenReaderInstructions: { draggable: 'Para mover una sesión con teclado usa el selector de día de la biblioteca.' } }}
      >
      <div className="wb__grid">

        {/* ══ COLUMNA IZQUIERDA: CABECERA Y CALENDARIO SEMANAL ══ */}
        <div className="wb__col wb__col--left">

          {/* Cabecera compacta: lo importante es ver el macrociclo, no este formulario */}
          <div className="wb__meta wb__meta--program">
            <div className="wb__meta-field wb__meta-field--name">
              <label className="wb__meta-label" htmlFor="pb-name">Nombre *</label>
              <input
                id="pb-name"
                type="text"
                className="wb__meta-input"
                placeholder="ej. Macrociclo Fuerza 12 Semanas"
                value={name}
                onChange={e => { setName(e.target.value); setErrorMsg(''); }}
                required
              />
            </div>

            <div className="wb__meta-field wb__meta-field--weeks">
              <label className="wb__meta-label">Semanas</label>
              <div className="wb__stepper">
                <button type="button" className="wb__stepper-btn" onClick={() => handleRemoveWeek(weeks.length - 1)} disabled={weeks.length <= 1} title="Quitar la última semana">−</button>
                <span className="wb__stepper-value">{weeks.length}</span>
                <button type="button" className="wb__stepper-btn" onClick={handleAddWeek} title="Añadir una semana">+</button>
              </div>
            </div>

            <div className="wb__meta-field wb__meta-field--goal">
              <label className="wb__meta-label" htmlFor="pb-goal">Objetivo</label>
              <input
                id="pb-goal"
                type="text"
                className="wb__meta-input"
                placeholder="Enfoque fisiológico, volumen, pautas..."
                value={description}
                onChange={e => setDescription(e.target.value)}
              />
            </div>
          </div>

          <TagSelector
            groups={groupCatalog.groups}
            subgroups={groupCatalog.subgroups}
            clients={clients}
            value={tags}
            onChange={setTags}
          />

          {errorMsg && <p className="wb__error">{errorMsg}</p>}

          {/* ══ PESTAÑAS DE SEMANA (en modo fácil no hacen falta: todas son iguales) ══ */}
          {mode === 'normal' && (
            <div className="wb__week-tabs">
              {weeks.map((w, idx) => (
                <WeekTab
                  key={idx}
                  idx={idx}
                  active={activeWeekIdx === idx}
                  hasSessions={w.days.some(d => !d.restDay && d.workoutId)}
                  canDrop={!!dragInfo}
                  onClick={() => setActiveWeekIdx(idx)}
                />
              ))}
            </div>
          )}
          {mode === 'easy' && (
            <p className="pb__easy-hint">Modo fácil: elige una sesión por día y se repite en las {weeks.length} semanas. Cambia a Normal para ajustar semanas sueltas.</p>
          )}

          {/* ══ SEMANA ACTIVA ══ */}
          {activeWeek && (
            <div className="wb__block-card wb__block-card--active">
              <div className="wb__block-header">
                <span className="wb__block-order">S{activeWeek.weekNumber}</span>
                <input
                  type="text"
                  className="wb__block-title-input"
                  value={activeWeek.name}
                  onChange={e => handleUpdateWeekField(activeWeekIdx, 'name', e.target.value)}
                  placeholder="Nombre de la semana..."
                />
                {mode === 'normal' && <div className="wb__block-header-actions">
                  <button type="button" className="wb__icon-btn" onClick={() => handleDuplicateWeek(activeWeekIdx)} title="Duplicar esta estructura en otra semana">⧉</button>
                  <button type="button" className="wb__icon-btn wb__icon-btn--danger" onClick={() => handleRemoveWeek(activeWeekIdx)} disabled={weeks.length <= 1} title="Eliminar esta semana">✕</button>
                </div>}
              </div>

              <div className="wb__week-fields">
                <input
                  type="text"
                  className="wb__field-input"
                  placeholder="Fase (ej. Preparación general)"
                  value={activeWeek.phase}
                  onChange={e => handleUpdateWeekField(activeWeekIdx, 'phase', e.target.value)}
                />
                <input
                  type="text"
                  className="wb__field-input"
                  placeholder="Objetivo de la semana"
                  value={activeWeek.objectives}
                  onChange={e => handleUpdateWeekField(activeWeekIdx, 'objectives', e.target.value)}
                />
                <input
                  type="text"
                  className="wb__field-input"
                  placeholder="Notas"
                  value={activeWeek.notes}
                  onChange={e => handleUpdateWeekField(activeWeekIdx, 'notes', e.target.value)}
                />
              </div>

              <SortableContext items={activeWeek.days.map(d => dayIdOf(activeWeekIdx, d.dayOffset))} strategy={verticalListSortingStrategy}>
              <div className="wb__block-exercises-list">
                {activeWeek.days.map(day => {
                  const workoutObj = workouts.find(wo => wo.id === day.workoutId);
                  const kind = workoutObj ? SESSION_KINDS[sessionKind(workoutObj.blocks, workoutObj.kindOverride)] : null;
                  const hasSession = !day.restDay && day.workoutId;
                  return (
                    <DayRow key={day.dayOffset} id={dayIdOf(activeWeekIdx, day.dayOffset)} reduceMotion={reduceMotion} sortable={!!hasSession && mode === 'normal'}>
                      {({ setNodeRef, listeners, isDragging, isOver, style }) => (
                        <div
                          ref={setNodeRef}
                          style={style}
                          className={'wb__day-row pb__day' + (hasSession && mode === 'normal' ? ' pb__day--grab' : '') + (isDragging ? ' bld__ex--ghost' : '') + (isOver && !isDragging ? ' wb__day-row--drop' : '')}
                          {...(hasSession && mode === 'normal' ? listeners : {})}
                        >
                          <span className="wb__day-name">{DAY_SHORT[day.dayOffset]}</span>

                          {mode === 'easy' ? (
                            <div className="pb__day-pick" data-no-dnd>
                              <FilterSelect
                                value={hasSession ? day.workoutId : null}
                                onChange={v => v ? handleAddWorkoutToDay(activeWeekIdx, day.dayOffset, v) : handleClearDay(activeWeekIdx, day.dayOffset)}
                                options={workouts.map(w => ({ value: w.id, label: w.name }))}
                                placeholder="Descanso · elige una sesión"
                              />
                            </div>
                          ) : day.restDay ? (
                            <span className="wb__day-rest">Descanso · arrastra una sesión o pulsa + en la biblioteca</span>
                          ) : (
                            <span className="wb__day-workout">
                              {kind && <span className="pb__bar" style={{ background: kind.color }} title={`Sesión de ${kind.label.toLowerCase()}`} aria-hidden="true" />}
                              {workoutObj ? workoutObj.name : 'Sesión no encontrada'}
                            </span>
                          )}

                          <input
                            type="text"
                            className="wb__day-notes"
                            placeholder="Notas del día..."
                            aria-label={`Notas del ${DAY_NAMES[day.dayOffset].toLowerCase()}`}
                            value={day.notes}
                            onChange={e => handleUpdateDayField(activeWeekIdx, day.dayOffset, 'notes', e.target.value)}
                          />

                          {hasSession && mode === 'normal' && <GripVertical size={14} className="pb__grip" aria-hidden="true" />}
                          {hasSession && mode === 'normal' && (
                            <button type="button" className="wb__icon-btn wb__icon-btn--danger" aria-label={`Quitar la sesión del ${DAY_NAMES[day.dayOffset].toLowerCase()}`} onClick={() => handleClearDay(activeWeekIdx, day.dayOffset)} title="Quitar la sesión de este día">✕</button>
                          )}
                        </div>
                      )}
                    </DayRow>
                  );
                })}
              </div>
              </SortableContext>
            </div>
          )}
        </div>

        {/* ══ COLUMNA DERECHA: BIBLIOTECA DE ENTRENAMIENTOS ═════════ */}
        <div className="wb__col wb__col--right">
          <h2 className="wb__section-title">Sesiones</h2>

          <div className="pb__lib-tools">
            <input
              type="text"
              className="wb__field-input"
              placeholder="Buscar sesión..."
              aria-label="Buscar sesión"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <SegmentedControl
              ariaLabel="Tipo de sesión"
              size="sm"
              value={kindFilter}
              onChange={setKindFilter}
              options={[
                { value: 'all', label: 'Todas' },
                { value: 'strength', label: 'Fuerza' },
                { value: 'mixed', label: 'Mixto' },
                { value: 'cardio', label: 'Cardio' }
              ]}
            />
            <SegmentedControl
              ariaLabel="Orden de las sesiones"
              size="sm"
              value={sortBy}
              onChange={setSortBy}
              options={[
                { value: 'recent', label: 'Añadidas recientemente' },
                { value: 'az', label: 'A-Z' }
              ]}
            />
          </div>

          <div className="wb__library-list">
            {filteredWorkouts.length === 0 && (
              <p className="wb__empty-hint">No hay entrenamientos que encajen con la búsqueda.</p>
            )}

            {filteredWorkouts.map(w => (
              <LibraryDraggable key={w.id} id={`lib:${w.id}`} data={{ type: 'library', workoutId: w.id, name: w.name, sub: `${w.estimatedDurationMinutes || 0} min` }}>
              {({ setNodeRef, listeners, isDragging }) => (
              <div
                ref={setNodeRef}
                {...listeners}
                className={'wb__library-item' + (isDragging ? ' bld__lib-card--dragging' : '')}
                title="Arrástrala a un día de la semana activa, o pulsa +"
              >
                <div className="wb__library-item-info">
                  <span className="wb__library-item-name">{w.name}</span>
                  <span className="wb__library-item-cat">
                    {w.estimatedDurationMinutes} min · {w.blocks?.length || 0} bloques
                  </span>
                </div>

                <div className="wb__library-item-actions" style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="wb__add-btn"
                    onClick={() => setDayPickerFor(dayPickerFor === w.id ? null : w.id)}
                    title="Elegir día de la semana activa"
                  >
                    +
                  </button>

                  {dayPickerFor === w.id && (
                    <div className="wb__day-picker" onMouseLeave={() => setDayPickerFor(null)}>
                      <span className="wb__day-picker-title">Semana {activeWeekIdx + 1} — elige el día</span>
                      {DAY_NAMES.map((label, i) => {
                        const ocupado = !activeWeek?.days[i]?.restDay;
                        return (
                          <button
                            key={i}
                            type="button"
                            className="wb__day-picker-option"
                            onClick={() => handlePickDay(i)}
                          >
                            {label}
                            {ocupado && <span className="wb__day-picker-flag">ocupa día</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
              )}
              </LibraryDraggable>
            ))}
          </div>
        </div>

      </div>

      <DragOverlay dropAnimation={reduceMotion ? null : { duration: 180, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' }}>
        {dragInfo ? (
          <div className="bld__overlay">
            {dragInfo.kind && <span className="pb__bar" style={{ background: SESSION_KINDS[sessionKind(dragInfo.kind.blocks, dragInfo.kind.kindOverride)].color }} aria-hidden="true" />}
            <div className="pb__overlay-text">
              <strong>{dragInfo.name}</strong>
              {dragInfo.sub && <span>{dragInfo.sub}</span>}
            </div>
          </div>
        ) : null}
      </DragOverlay>
      </DndContext>
    </div>
  );
}
