import { useState, useEffect, useRef } from 'react';
import { X, Play, Check, Search, Upload, Image as ImageIcon } from 'lucide-react';
import { storage, KEYS } from '../services/storage';
import { toast } from '../utils/toast';
import { getExerciseCategoryIds, getExerciseSubcategoryIds, sortByName } from '../utils/exerciseCatalog';
import { overlayCloseProps } from '../utils/overlayClose';
import { categoryColor } from '../utils/categoryColors';
import { extractYouTubeId, getYouTubeThumbnail, getYouTubeEmbedUrl, isYouTubeShorts } from '../utils/youtubeHelpers';
import PanelResizer from './builder/PanelResizer';
import { useStoredState } from '../hooks/useStoredState';
import { useMediaQuery } from '../hooks/useMediaQuery';
import CategoryMark from './ui/CategoryMark';
import SegmentedControl from './ui/SegmentedControl';
import { EXERCISE_KINDS, CARDIO_METRICS, exerciseKind, cardioMetricsOf, legacyExerciseType } from '../utils/exerciseTypes';
import './ExerciseFormModal.css';

// Columna izquierda (vídeo, descripción, foto): entre 320 px y el 60 % del
// ancho, recordado en este navegador (clave distinta a la del constructor).
const LEFT_MIN = 320;
const LEFT_DEFAULT = 500;
const LEFT_STORAGE_KEY = 'julit.ejercicio.anchoColumnaIzquierda';
const METRICS_ERROR = 'Marca al menos una cosa que se pueda prescribir (tiempo, distancia…).';

function formFromExercise(ex) {
  return {
    name: ex?.name || '',
    // Tipo: Fuerza o Cardio; en los de cardio, qué se puede prescribir.
    kind: exerciseKind(ex),
    cardioMetrics: ex && exerciseKind(ex) === 'cardio' ? cardioMetricsOf(ex) : ['time', 'distance'],
    categoryIds: ex ? getExerciseCategoryIds(ex) : [],
    subcategoryIds: ex ? getExerciseSubcategoryIds(ex) : [],
    description: ex?.description || '',
    technicalInstructions: ex?.technicalInstructions || '',
    image: ex?.image || '',
    videoUrl: ex?.videoUrl || '',
    trackLoads: ex?.trackLoads === true
  };
}

export default function ExerciseFormModal({
  editingEx = null,
  onClose,
  onSave
}) {
  // Catálogos
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const [catalogsLoaded, setCatalogsLoaded] = useState(false);

  // Formulario: se rellena al montar, sin esperar a cargar los catálogos.
  // Antes se rellenaba cuando terminaba esa carga, así que lo que se
  // escribiese mientras tanto se perdía de golpe.
  const [form, setForm] = useState(() => formFromExercise(editingEx));
  const [initialForm] = useState(() => formFromExercise(editingEx));

  const [formError, setFormError] = useState('');

  // Ancho ajustable de las columnas (en el móvil, una sola columna sin tirador)
  const isNarrow = useMediaQuery('(max-width: 860px)');
  const bodyRef = useRef(null);
  const leftRef = useRef(null);
  const [bodyWidth, setBodyWidth] = useState(0);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => setBodyWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const leftMax = Math.max(LEFT_MIN, Math.round((bodyWidth || 1100) * 0.6));
  const [storedLeft, setLeftWidth] = useStoredState(LEFT_STORAGE_KEY, LEFT_DEFAULT);
  const leftWidth = Math.min(leftMax, Math.max(LEFT_MIN, Number(storedLeft) || LEFT_DEFAULT));

  // Cargar catálogos
  useEffect(() => {
    async function loadData() {
      const dbCats = await storage.getEntities(KEYS.EX_CATEGORIES);
      const dbSubs = await storage.getEntities(KEYS.EX_SUBCATEGORIES);
      setCategories(sortByName(dbCats));
      setSubcategories(sortByName(dbSubs));
      setCatalogsLoaded(true);
    }
    loadData();
  }, []);

  // Cerrar sin guardar pide confirmación si hay cambios, para no perder lo
  // escrito por un cierre accidental.
  const handleClose = () => {
    const dirty = JSON.stringify(form) !== JSON.stringify(initialForm);
    if (dirty && !window.confirm('Tienes cambios sin guardar en este ejercicio. ¿Cerrar y descartarlos?')) return;
    onClose();
  };

  const toggleCategory = (id) => {
    setForm(f => ({
      ...f,
      categoryIds: f.categoryIds.includes(id)
        ? f.categoryIds.filter(c => c !== id)
        : [...f.categoryIds, id]
    }));
    setFormError('');
  };

  // Subcategorías de cualquiera de las categorías marcadas
  const filteredSubcategories = subcategories.filter(
    s => form.categoryIds.includes(String(s.categoryId))
  );

  // Si se desmarca una categoría, las subcategorías que dependían solo de
  // ella dejan de ser válidas y se quitan de la selección. No se hace hasta
  // tener cargados los catálogos: con la lista aún vacía se quitarían todas
  // las subcategorías del ejercicio nada más abrirlo.
  useEffect(() => {
    if (!catalogsLoaded) return;
    const validIds = new Set(filteredSubcategories.map(s => String(s.id)));
    setForm(f => {
      const pruned = f.subcategoryIds.filter(id => validIds.has(id));
      if (pruned.length === f.subcategoryIds.length) return f;
      return { ...f, subcategoryIds: pruned };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.categoryIds, subcategories, catalogsLoaded]);

  // Procesar archivo de imagen con canvas y fondo blanco neutro
  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('El archivo seleccionado debe ser una imagen válida.');
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      toast.error('La imagen original es demasiado grande. Selecciona un archivo menor a 4MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const MAX_SIDE = 800;

        if (width > height) {
          if (width > MAX_SIDE) {
            height *= MAX_SIDE / width;
            width = MAX_SIDE;
          }
        } else {
          if (height > MAX_SIDE) {
            width *= MAX_SIDE / height;
            height = MAX_SIDE;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        // Fondo blanco neutro para evitar transparencias negras en JPEG
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);

        ctx.drawImage(img, 0, 0, width, height);

        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.75);
        setForm(f => ({ ...f, image: compressedBase64 }));
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setFormError('El nombre del ejercicio es obligatorio.');
      return;
    }
    if (form.categoryIds.length === 0) {
      setFormError('Selecciona al menos una categoría.');
      return;
    }

    if (form.kind === 'cardio' && form.cardioMetrics.length === 0) {
      setFormError(METRICS_ERROR);
      return;
    }

    // `type` (cómo se mide, lo usa la analítica) se conserva en los de
    // fuerza; en los de cardio pasa a Tiempo o Distancia.
    const wasCardio = exerciseKind(editingEx) === 'cardio';
    const exerciseData = {
      name: trimmedName,
      kind: form.kind,
      cardioMetrics: form.kind === 'cardio' ? form.cardioMetrics : [],
      type: legacyExerciseType(form.kind, form.cardioMetrics, wasCardio ? null : editingEx?.type),
      categoryIds: form.categoryIds,
      subcategoryIds: form.subcategoryIds,
      description: form.description.trim(),
      technicalInstructions: form.technicalInstructions.trim(),
      image: form.image,
      videoUrl: form.videoUrl.trim(),
      // Seguimiento de cargas: solo en ejercicios de fuerza
      trackLoads: form.kind === 'strength' && form.trackLoads
    };

    if (editingEx) {
      exerciseData.id = editingEx.id;
      // La estrella antigua (compartida) se conserva tal cual: sirve de punto
      // de partida a quien aún no tiene sus propios favoritos.
      if (editingEx.favorite) exerciseData.favorite = true;
      exerciseData.status = editingEx.status || 'active';
      exerciseData.createdAt = editingEx.createdAt;
    }

    try {
      const saved = await storage.saveExercise(exerciseData);
      toast.success('Ejercicio guardado');
      if (onSave) onSave(saved);
      onClose();
    } catch (err) {
      console.error(err);
      toast.error("No se ha podido guardar la imagen en local por falta de espacio. Se conservaron los datos del formulario.");
    }
  };

  // ── Selección de categorías y subcategorías ──
  // Marcar una subcategoría marca también su categoría.
  const toggleSubcategoryPill = (sc) => {
    const id = String(sc.id);
    const catId = String(sc.categoryId);
    setForm(f => {
      const selected = f.subcategoryIds.includes(id);
      return {
        ...f,
        subcategoryIds: selected ? f.subcategoryIds.filter(x => x !== id) : [...f.subcategoryIds, id],
        categoryIds: !selected && catId && !f.categoryIds.includes(catId) ? [...f.categoryIds, catId] : f.categoryIds
      };
    });
    setFormError('');
  };

  const [catSearch, setCatSearch] = useState('');
  const q = catSearch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const matches = (name) => (name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(q);
  const catalogGroups = categories.map(cat => {
    const subs = subcategories.filter(sc => String(sc.categoryId) === String(cat.id));
    if (!q || matches(cat.name)) return { cat, subs };
    const hits = subs.filter(sc => matches(sc.name));
    return hits.length ? { cat, subs: hits } : null;
  }).filter(Boolean);

  const nCats = form.categoryIds.length;
  const nSubs = form.subcategoryIds.length;
  const videoId = extractYouTubeId(form.videoUrl.trim());
  const [previewPlaying, setPreviewPlaying] = useState(false);
  useEffect(() => { setPreviewPlaying(false); }, [videoId]);

  // Escape cierra (con el mismo aviso de cambios sin guardar).
  const handleCloseRef = useRef(handleClose);
  handleCloseRef.current = handleClose;
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') handleCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const nameError = formError && !form.name.trim() ? formError : '';
  const metricsError = formError && formError === METRICS_ERROR ? formError : '';
  const catError = formError && form.name.trim() && !metricsError ? formError : '';

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="exf-kicker" {...overlayCloseProps(handleClose)}>
      <div className="el__modal modal--wide exf" onClick={e => e.stopPropagation()}>
        <form className="exf__form" onSubmit={handleSubmit} noValidate>
          {/* Cabecera compacta: "Nuevo ejercicio" pequeño y el nombre en la
              misma franja. */}
          <div className="exf__head">
            <div className="exf__head-main">
              <span id="exf-kicker" className="exf__kicker">{editingEx ? 'Editar ejercicio' : 'Nuevo ejercicio'}</span>
              <input
                id="ex-name"
                type="text"
                className={`exf__name ${nameError ? 'exf__name--error' : ''}`}
                placeholder="Nombre del ejercicio, p. ej. Press militar con mancuernas"
                aria-label="Nombre del ejercicio"
                aria-invalid={!!nameError}
                aria-describedby={nameError ? 'exf-name-error' : undefined}
                value={form.name}
                onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setFormError(''); }}
                required
                autoFocus
              />
              {nameError && <p id="exf-name-error" className="exf__error">{nameError}</p>}
            </div>
            <button type="button" className="el__modal-close" onClick={handleClose} aria-label="Cerrar">
              <X size={20} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          <div className="exf__body" ref={bodyRef} style={isNarrow ? undefined : { '--exf-left': `${leftWidth}px` }}>
            {/* Izquierda: tipo, vídeo con vista previa, descripción y foto */}
            <div className="exf__col" ref={leftRef}>
              <div className="el__field">
                <span className="el__label" id="exf-kind-label">Tipo</span>
                <div className="exf__kind">
                  <SegmentedControl
                    ariaLabel="Tipo de ejercicio"
                    options={EXERCISE_KINDS.map(k => ({ value: k.id, label: k.label }))}
                    value={form.kind}
                    onChange={kind => { setForm(f => ({ ...f, kind })); setFormError(''); }}
                  />
                </div>
                {form.kind === 'cardio' && (
                  <div className="exf__metrics" role="group" aria-label="Qué se puede prescribir">
                    <span className="exf__metrics-label">Se prescribe:</span>
                    {CARDIO_METRICS.map(m => {
                      const on = form.cardioMetrics.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          className={`exf__pill exf__pill--sub ${on ? 'exf__pill--on' : ''}`}
                          aria-pressed={on}
                          onClick={() => {
                            setForm(f => ({
                              ...f,
                              cardioMetrics: on ? f.cardioMetrics.filter(x => x !== m.id) : CARDIO_METRICS.map(x => x.id).filter(id => id === m.id || f.cardioMetrics.includes(id))
                            }));
                            setFormError('');
                          }}
                        >
                          {on && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                )}
                {metricsError && <p className="exf__error">{metricsError}</p>}
                {form.kind === 'strength' && (
                  <label className="exf__check">
                    <input type="checkbox" checked={form.trackLoads} onChange={e => setForm(f => ({ ...f, trackLoads: e.target.checked }))} />
                    <span>
                      Seguimiento de cargas
                      <small>El deportista anota kg, repeticiones y RIR en cada serie y se calcula su progreso.</small>
                    </span>
                  </label>
                )}
              </div>

              <div className="el__field">
                <label htmlFor="ex-video" className="el__label">Vídeo de YouTube</label>
                <input
                  id="ex-video"
                  type="url"
                  className="el__input exf__input"
                  placeholder="https://www.youtube.com/watch?v=…"
                  value={form.videoUrl}
                  onChange={e => setForm(f => ({ ...f, videoUrl: e.target.value }))}
                />
                {form.videoUrl.trim() && !videoId && (
                  <p className="exf__hint exf__hint--warn">No parece un enlace de YouTube: no se podrá ver el vídeo.</p>
                )}
                {videoId && (
                  <div className={`exf__video ${isYouTubeShorts(form.videoUrl) ? 'exf__video--vertical' : ''}`}>
                    {previewPlaying ? (
                      <iframe
                        src={getYouTubeEmbedUrl(form.videoUrl.trim(), { autoplay: true })}
                        title="Vista previa del vídeo"
                        frameBorder="0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    ) : (
                      <button type="button" className="exf__video-thumb" onClick={() => setPreviewPlaying(true)} aria-label="Ver la vista previa del vídeo">
                        <img src={getYouTubeThumbnail(form.videoUrl.trim())} alt="" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />
                        <span className="exf__video-play" aria-hidden="true"><Play size={20} strokeWidth={2.5} fill="currentColor" /></span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="el__field">
                <label htmlFor="ex-desc" className="el__label">Descripción</label>
                <textarea
                  id="ex-desc"
                  className="el__input exf__input"
                  placeholder="Breve descripción del ejercicio y su objetivo…"
                  rows="3"
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                />
              </div>

              <div className="el__field">
                <label htmlFor="ex-tech" className="el__label">Instrucciones técnicas</label>
                <textarea
                  id="ex-tech"
                  className="el__input exf__input"
                  placeholder="Agarre, postura, rango de movimiento, tempo…"
                  rows="2"
                  value={form.technicalInstructions}
                  onChange={e => setForm(f => ({ ...f, technicalInstructions: e.target.value }))}
                />
              </div>

              <div className="el__field">
                <span className="el__label">Foto</span>
                <div className="exf__photo">
                  {form.image ? (
                    <img src={form.image} className="exf__photo-img" alt="Vista previa de la foto del ejercicio" />
                  ) : (
                    <span className="exf__photo-empty" aria-hidden="true"><ImageIcon size={22} strokeWidth={1.75} /></span>
                  )}
                  <div className="exf__photo-actions">
                    <label className="exf__photo-btn">
                      <Upload size={15} strokeWidth={2} aria-hidden="true" />
                      {form.image ? 'Cambiar foto' : 'Subir foto'}
                      <input id="ex-photo" type="file" accept="image/*" className="exf__file" onChange={handleImageChange} />
                    </label>
                    {form.image && (
                      <button type="button" className="exf__photo-remove" onClick={() => setForm(f => ({ ...f, image: '' }))}>
                        Quitar
                      </button>
                    )}
                    <span className="exf__hint">JPG o PNG, hasta 4 MB.</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Tirador para repartir el ancho entre las dos columnas */}
            {!isNarrow && (
              <PanelResizer
                className="exf__resizer"
                value={leftWidth}
                min={LEFT_MIN}
                max={leftMax}
                onChange={setLeftWidth}
                containerRef={leftRef}
                label="Ancho de la columna del vídeo y la descripción"
              />
            )}

            {/* Derecha: tarjeta alta con todas las categorías y subcategorías */}
            <section className={`exf__cats ${catError ? 'exf__cats--error' : ''}`} aria-labelledby="exf-cats-title">
              <div className="exf__cats-head">
                <h3 id="exf-cats-title" className="exf__cats-title">Categorías *</h3>
                <span className={`exf__counter ${nCats + nSubs > 0 ? 'exf__counter--on' : ''}`} aria-live="polite">
                  {nCats + nSubs === 0
                    ? 'Ninguna elegida'
                    : `${nCats} categoría${nCats === 1 ? '' : 's'} · ${nSubs} subcategoría${nSubs === 1 ? '' : 's'}`}
                </span>
              </div>
              {categories.length > 8 && (
                <div className="exf__cats-search">
                  <Search size={15} strokeWidth={2.25} aria-hidden="true" />
                  <input
                    type="search"
                    value={catSearch}
                    onChange={e => setCatSearch(e.target.value)}
                    placeholder="Filtrar categorías…"
                    aria-label="Filtrar categorías y subcategorías"
                  />
                </div>
              )}
              {catError && <p className="exf__error exf__error--cats">{catError}</p>}

              <div className="exf__cats-list">
                {!catalogsLoaded && <p className="exf__hint">Cargando categorías…</p>}
                {catalogsLoaded && categories.length === 0 && (
                  <p className="exf__hint">No hay categorías creadas. Créalas con el botón "Categorías" de Ejercicios.</p>
                )}
                {catalogsLoaded && categories.length > 0 && catalogGroups.length === 0 && (
                  <p className="exf__hint">Nada coincide con "{catSearch.trim()}".</p>
                )}
                {catalogGroups.map(({ cat, subs }) => {
                  const id = String(cat.id);
                  const on = form.categoryIds.includes(id);
                  return (
                    <div key={cat.id} className={`exf__group ${on ? 'exf__group--on' : ''}`} style={{ '--cat-color': categoryColor(cat.id, categories) }}>
                      <button type="button" className={`exf__pill exf__pill--cat ${on ? 'exf__pill--on' : ''}`} aria-pressed={on} onClick={() => toggleCategory(id)}>
                        <CategoryMark color={categoryColor(cat.id, categories)}>{cat.name}</CategoryMark>
                        {on && <Check className="exf__cat-check" size={14} strokeWidth={3} aria-hidden="true" />}
                      </button>
                      {subs.length > 0 && (
                        <div className="exf__subs">
                          {subs.map(sc => {
                            const sOn = form.subcategoryIds.includes(String(sc.id));
                            return (
                              <button key={sc.id} type="button" className={`exf__pill exf__pill--sub ${sOn ? 'exf__pill--on' : ''}`} aria-pressed={sOn} onClick={() => toggleSubcategoryPill(sc)}>
                                {sOn && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                                {sc.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <div className="el__modal-actions exf__actions">
            <button type="button" className="el__btn el__btn--ghost" onClick={handleClose}>
              Cancelar
            </button>
            <button type="submit" className="el__btn el__btn--primary">
              {editingEx ? 'Guardar cambios' : 'Crear ejercicio'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
