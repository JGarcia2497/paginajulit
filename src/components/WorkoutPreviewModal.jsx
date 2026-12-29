import TestTag from './ui/TestTag';
import { useState, useEffect } from 'react';
import { storage } from '../services/storage';
import { getYouTubeThumbnail } from '../utils/youtubeHelpers';
import './WorkoutPreviewModal.css';
import { overlayCloseProps } from '../utils/overlayClose';
import { roundsText, formatIntensity, blockToneVars, getBlockType } from '../utils/blockTypes';
import FormatHelp from './ui/FormatHelp';
import { isCardioEntry, entryDoseText, entryIntensityText, cadenceText, intervalStructureLines, intervalTotalText, mixedStructureText, continuousStructureLines, blockZoneSegments, stationKind } from '../utils/cardioZones';
import ZoneStrip from './ui/ZoneStrip';
import { Clock, Dumbbell, ChevronDown, Copy, Pencil, Send, Layers } from 'lucide-react';

// Objetivo de la serie con el mismo criterio que el PDF: si son reps
// numéricas se añade "reps", si el coach escribió otra cosa (rango, "AMRAP",
// segundos...) se muestra tal cual.
function formatObjetivo(ex, layout) {
  if (isCardioEntry(ex)) {
    // En intervalos, la dosis va en la estructura del bloque.
    const parts = layout === 'intervals' ? [] : [entryDoseText(ex), entryIntensityText(ex)];
    return [...parts, cadenceText(ex)].filter(Boolean).join(' · ') || '—';
  }
  const reps = (ex.plannedReps ?? '').toString().trim();
  const repsPart = /^\d+$/.test(reps) ? `${reps} reps` : (reps || '—');
  const hasLoad = ex.loadValue !== null && ex.loadValue !== undefined && ex.loadValue !== '';
  const pct = !hasLoad && ex.loadPercent ? `${String(ex.loadPercent).replace('.', ',')} % 1RM` : '';
  const sets = ex.fromCycle && Number(ex.plannedSets) > 0 ? `${ex.plannedSets} × ` : '';
  const base = `${sets}${repsPart}${hasLoad ? ` @ ${ex.loadValue} kg` : (pct ? ` @ ${pct}` : '')}`;
  const intensity = formatIntensity(ex);
  return intensity ? `${base} · ${intensity}` : base;
}

function formatDescanso(ex) {
  return ex.restSeconds ? `${ex.restSeconds} s` : '—';
}

// Miniatura del ejercicio: su imagen, o la del vídeo de YouTube si no tiene.
function PreviewThumb({ exercise }) {
  const [imgError, setImgError] = useState(false);
  const src = imgError ? null : (exercise?.image || getYouTubeThumbnail(exercise?.videoUrl));

  if (!src) {
    return <span className="wpv__thumb wpv__thumb--empty" aria-hidden="true"><Dumbbell size={18} strokeWidth={1.75} /></span>;
  }
  return (
    <img
      src={src}
      alt=""
      className="wpv__thumb"
      loading="lazy"
      onError={() => setImgError(true)}
    />
  );
}

/* Fila de ejercicio compacta: de un vistazo se ven número, imagen, nombre,
   objetivo y descanso, para saber qué hay dentro del entrenamiento sin
   abrirlo. Solo las notas del entrenador quedan plegadas tras la flecha. */
function PreviewExerciseRow({ ex, n, exercise, expanded, onToggle, layout }) {
  const hasNotes = !!(ex.instructions && ex.instructions.trim());

  return (
    <div className="wpv__exercise">
      <button
        type="button"
        className="wpv__exercise-head"
        onClick={onToggle}
        aria-expanded={expanded}
        disabled={!hasNotes}
      >
        <span className="wpv__exercise-num">{n}.</span>
        {layout === 'mixed' && <span className="station-bar" style={{ '--station-color': stationKind(ex).color }} role="img" aria-label={stationKind(ex).label} />}
        <PreviewThumb exercise={exercise} />
        <span className="wpv__exercise-name">{exercise?.name || 'Ejercicio'}{ex.isTest && <TestTag />}</span>
        <span className="wpv__exercise-stat wpv__exercise-stat--goal">{formatObjetivo(ex, layout)}</span>
        <span className="wpv__exercise-stat wpv__exercise-stat--rest">
          {!isCardioEntry(ex) && layout !== 'mixed' && <><Clock size={13} strokeWidth={2} aria-hidden="true" /> {formatDescanso(ex)}</>}
        </span>
        <span className={`wpv__chevron ${hasNotes ? '' : 'wpv__chevron--hidden'} ${expanded ? 'wpv__chevron--open' : ''}`} title={hasNotes ? 'Ver notas del entrenador' : undefined}><ChevronDown size={15} strokeWidth={2} aria-hidden="true" /></span>
      </button>

      {expanded && hasNotes && (
        <p className="wpv__exercise-notes">{ex.instructions.trim()}</p>
      )}
    </div>
  );
}

/* Bloques de cardio: estructura en texto (intervalos, formato del mixto) y
   la franja por zonas. */
function CardioStructure({ block }) {
  const layout = getBlockType(block.type).layout;
  const lines = layout === 'intervals'
    ? [...intervalStructureLines(block), intervalTotalText(block) && `Total ${intervalTotalText(block)}`].filter(Boolean)
    : layout === 'mixed' ? [mixedStructureText(block)] : layout === 'continuous' ? continuousStructureLines(block) : [];
  return (
    <div className="wpv__cardio">
      {lines.length > 0 && <p className="wpv__cardio-lines">{lines.join(' · ')}</p>}
      {layout !== 'mixed' && <ZoneStrip segments={blockZoneSegments(block)} />}
      {layout === 'mixed' && <FormatHelp block={block} />}
    </div>
  );
}

/* Solo salen los botones cuyo manejador se pasa. */
export default function WorkoutPreviewModal({ workout, onClose, onEdit, onDuplicate, onAssign }) {
  const [exercisesById, setExercisesById] = useState(new Map());
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState({});

  useEffect(() => {
    let cancelled = false;
    async function loadExercises() {
      try {
        const exs = await storage.getExercises();
        if (cancelled) return;
        setExercisesById(new Map(exs.map(e => [String(e.id), e])));
      } catch (err) {
        console.error('No se pudieron cargar los ejercicios para la vista previa:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadExercises();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggleExercise = (exId) => {
    setExpanded(prev => ({ ...prev, [exId]: !prev[exId] }));
  };

  const blocks = workout.blocks || [];
  const totalExercises = blocks.reduce((n, b) => n + (b.exercises?.length || 0), 0);

  // Numeración continua a lo largo de todo el entrenamiento (1, 2, 3...)
  // en vez de reiniciarla en cada bloque.
  let exerciseCounter = 0;

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal wpv__modal" onClick={e => e.stopPropagation()}>
        <div className="el__modal-header">
          <h2 className="el__modal-title">{workout.name}</h2>
          <button className="el__modal-close" onClick={onClose} aria-label="Cerrar vista previa">✕</button>
        </div>

        <div className="el__modal-body wpv__body">
          <div className="wpv__meta-row">
            <span className="wpv__meta-pill"><Clock size={13} strokeWidth={2} aria-hidden="true" /> {workout.estimatedDurationMinutes || 60} minutos</span>
            <span className="wpv__meta-pill"><Layers size={13} strokeWidth={2} aria-hidden="true" /> {blocks.length} bloque{blocks.length === 1 ? '' : 's'} · {totalExercises} ejercicio{totalExercises === 1 ? '' : 's'}</span>
            {workout.description && (
              <span className="wpv__description">{workout.description}</span>
            )}
          </div>

          {loading ? (
            <p className="wpv__loading">Cargando ejercicios…</p>
          ) : blocks.length === 0 ? (
            <p className="wpv__loading">Este entrenamiento todavía no tiene bloques.</p>
          ) : (
            blocks.map((block, bi) => {
              // Solo el nombre del bloque, en el color de su tipo y con su
              // fondo suave (el tipo no se muestra como etiqueta).
              return (
                <div key={block.id || bi} className="wpv__block" style={blockToneVars(block.type)}>
                  {/* Barrita del color del tipo · nombre en gris oscuro · "· 3 series"
                      y la descripción a la derecha, en gris claro. */}
                  <div className="wpv__block-head">
                    <span className="block-bar" aria-hidden="true" />
                    <span className="wpv__block-name">{block.name || 'Bloque'}</span>
                    <span className="wpv__block-rounds">· {roundsText(block)}</span>
                    {block.description && <span className="wpv__block-desc">{block.description}</span>}
                  </div>
                  {(block.exercises || []).map((ex, ei) => {
                    const exUid = ex.id || `${block.id}-${ei}`;
                    exerciseCounter += 1;
                    return (
                      <PreviewExerciseRow
                        key={exUid}
                        ex={ex}
                        n={exerciseCounter}
                        exercise={exercisesById.get(String(ex.exerciseId))}
                        expanded={!!expanded[exUid]}
                        onToggle={() => toggleExercise(exUid)}
                        layout={getBlockType(block.type).layout}
                      />
                    );
                  })}
                  {getBlockType(block.type).layout && (
                    <CardioStructure block={{ ...block, exercises: (block.exercises || []).map(e => ({ ...e, exerciseName: exercisesById.get(String(e.exerciseId))?.name || '' })) }} />
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="el__modal-actions">
          {onDuplicate && (
            <button type="button" className="el__btn el__btn--ghost" onClick={onDuplicate}>
              <Copy size={15} strokeWidth={2} aria-hidden="true" /> Duplicar
            </button>
          )}
          {onEdit && (
            <button type="button" className="el__btn el__btn--ghost" onClick={onEdit}>
              <Pencil size={15} strokeWidth={2} aria-hidden="true" /> Editar
            </button>
          )}
          {!onDuplicate && !onEdit && !onAssign && (
            <button type="button" className="el__btn el__btn--ghost" onClick={onClose}>Cerrar</button>
          )}
          {onAssign && (
            <button type="button" className="el__btn el__btn--primary" onClick={onAssign}>
              <Send size={15} strokeWidth={2} aria-hidden="true" /> Asignar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
