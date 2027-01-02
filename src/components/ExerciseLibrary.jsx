import { useState, useMemo, useEffect, useCallback } from 'react';
import { useViewState } from '../hooks/useViewState';
import { storage, KEYS } from '../services/storage';
import { toast } from '../utils/toast';
import { getYouTubeThumbnail, getYouTubeEmbedUrl, isYouTubeShorts } from '../utils/youtubeHelpers';
import { getExerciseCategoryIds, getExerciseSubcategoryIds, getExerciseCategoryNames, getExerciseSubcategoryNames, sortByName } from '../utils/exerciseCatalog';
import ExerciseFormModal from './ExerciseFormModal';
import { Tags, Plus, Search, Star, X, Play, Pencil, Trash2, TrendingUp, Check } from 'lucide-react';
import { categoryColor } from '../utils/categoryColors';
import FilterSelect from './ui/FilterSelect';
import CategoryMark from './ui/CategoryMark';
import { buildCategoryFilterOptions } from '../utils/categoryFilterOptions';
import { useExerciseFavorites } from '../hooks/useExerciseFavorites';
import PageHeader from './ui/PageHeader';
import ExerciseCategoryManager from './ExerciseCategoryManager';
import SegmentedControl from './ui/SegmentedControl';
import { KIND_FILTER_OPTIONS, matchesKindFilter, isCardioExercise, cardioMetricsText, exerciseKind, EXERCISE_KINDS } from '../utils/exerciseTypes';
import './ExerciseLibrary.css';
import { overlayCloseProps } from '../utils/overlayClose';

/* ─── Helpers ─────────────────────────────────────────────── */

function stripAccents(str) {
  if (!str) return '';
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// En la tarjeta caben pocas subcategorías en una línea; el resto, "+N".
const MAX_CARD_SUBCATEGORIES = 2;

/* ─── Sub-componente: Video / Imagen Preview ────────────── */
function VideoThumbnail({ videoUrl, name, image, big = false }) {
  const [imgError, setImgError] = useState(false);
  const thumbnailUrl = getYouTubeThumbnail(videoUrl);
  const src = (!imgError && image) ? image : (!imgError ? thumbnailUrl : null);
  const showImg = !!src;

  return (
    <div className={`el__card-img-wrap ${big ? 'el__card-img-wrap--big' : ''}`}>
      {showImg ? (
        <img
          src={src}
          alt={`Visualización de ${name}`}
          className="el__card-img"
          loading="lazy"
          onError={() => setImgError(true)}
        />
      ) : (
        <div className="el__card-img-fallback">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--gray-300)" strokeWidth="1.5" strokeLinecap="round">
            <rect x="2" y="6" width="20" height="14" rx="3"/>
            <path d="M8 10l6 4-6 4V10z" fill="var(--gray-200)" stroke="none"/>
          </svg>
          <span>Sin imagen</span>
        </div>
      )}

      {/* ▶ siempre visible si hay vídeo (antes solo al pasar el ratón). */}
      {videoUrl && (
        <span className="el__card-play" aria-hidden="true">
          <Play size={big ? 22 : 16} strokeWidth={2.5} fill="currentColor" />
        </span>
      )}
    </div>
  );
}

/* ─── Sub-componente: Modal de detalle de ejercicio ──────────
   Ventana ancha (hasta 1160 px; pantalla completa en el móvil): a la
   izquierda la foto o el vídeo, a la derecha categorías, descripción e
   instrucciones, para verlo todo sin hacer scroll. Si se abrió desde la
   imagen o ▶ de la tarjeta, el vídeo arranca solo. */
function ExerciseDetailModal({ exercise, categories, subcategories, favorite, onToggleFavorite, onEdit, onClose, autoPlay = false }) {
  const [playing, setPlaying] = useState(autoPlay && !!exercise.videoUrl);
  const exCats = getExerciseCategoryIds(exercise)
    .map(id => categories.find(c => String(c.id) === id))
    .filter(Boolean);
  const exSubIds = new Set(getExerciseSubcategoryIds(exercise));
  const exSubs = subcategories.filter(sc => exSubIds.has(String(sc.id)));
  const catIds = new Set(exCats.map(c => String(c.id)));
  const orphanSubs = exSubs.filter(sc => !catIds.has(String(sc.categoryId)));

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="ex-detail-title" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal el__modal--exercise-detail modal--wide" onClick={e => e.stopPropagation()}>
        <div className="el__detail-head">
          <h2 id="ex-detail-title" className="el__detail-title">{exercise.name}</h2>
          <div className="el__detail-actions">
            <button
              type="button"
              className={`el__detail-fav ${favorite ? 'el__detail-fav--on' : ''}`}
              onClick={onToggleFavorite}
              aria-pressed={favorite}
            >
              <Star size={16} strokeWidth={2.25} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" />
              {favorite ? 'En favoritos' : 'Favorito'}
            </button>
            {onEdit && (
              <button type="button" className="el__detail-fav" onClick={onEdit}>
                <Pencil size={15} strokeWidth={2} aria-hidden="true" style={{ color: 'var(--gray-500)' }} />
                Editar
              </button>
            )}
            <button type="button" className="el__modal-close" onClick={onClose} aria-label="Cerrar detalle">
              <X size={20} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="el__detail-body">
          <div className="el__detail-media">
            {playing && exercise.videoUrl ? (
              <div className={`el__video-aspect ${isYouTubeShorts(exercise.videoUrl) ? 'el__video-aspect--vertical' : ''}`}>
                <iframe
                  src={getYouTubeEmbedUrl(exercise.videoUrl, { autoplay: true })}
                  title={`Vídeo de ${exercise.name}`}
                  frameBorder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : exercise.videoUrl ? (
              <button type="button" className="el__media-btn" onClick={() => setPlaying(true)} aria-label={`Reproducir el vídeo de ${exercise.name}`}>
                <VideoThumbnail videoUrl={exercise.videoUrl} name={exercise.name} image={exercise.image} big />
              </button>
            ) : (
              <VideoThumbnail videoUrl={exercise.videoUrl} name={exercise.name} image={exercise.image} big />
            )}
            {/* Con vídeo en marcha, la foto (si la hay) se sigue viendo debajo. */}
            {playing && exercise.image && (
              <img src={exercise.image} alt={`Foto de ${exercise.name}`} className="el__detail-photo" />
            )}
          </div>

          <div className="el__detail-info">
            <section>
              <h3 className="el__detail-label">Tipo</h3>
              <p className="el__detail-text">
                {EXERCISE_KINDS.find(k => k.id === exerciseKind(exercise)).label}
                {isCardioExercise(exercise) && <span className="el__detail-muted"> · se prescribe: {cardioMetricsText(exercise).toLowerCase()}</span>}
              </p>
            </section>

            <section>
              <h3 className="el__detail-label">Categorías</h3>
              {exCats.length === 0 && orphanSubs.length === 0 ? (
                <p className="el__detail-empty">Sin categoría.</p>
              ) : (
                <ul className="el__detail-cats">
                  {exCats.map(cat => {
                    const subs = exSubs.filter(sc => String(sc.categoryId) === String(cat.id));
                    return (
                      <li key={cat.id} className="el__detail-cat">
                        <CategoryMark className="el__detail-cat-name" color={categoryColor(cat.id, categories)}>{cat.name}</CategoryMark>
                        {subs.length > 0 && (
                          <span className="el__detail-subs">
                            {subs.map(sc => <span key={sc.id} className="el__detail-sub">{sc.name}</span>)}
                          </span>
                        )}
                      </li>
                    );
                  })}
                  {orphanSubs.length > 0 && (
                    <li className="el__detail-cat">
                      <span className="el__detail-subs">
                        {orphanSubs.map(sc => <span key={sc.id} className="el__detail-sub">{sc.name}</span>)}
                      </span>
                    </li>
                  )}
                </ul>
              )}
            </section>

            <section>
              <h3 className="el__detail-label">Descripción</h3>
              <p className="el__detail-text">{exercise.description || 'Sin descripción.'}</p>
            </section>

            {exercise.technicalInstructions && (
              <section>
                <h3 className="el__detail-label">Instrucciones técnicas</h3>
                <p className="el__detail-text">{exercise.technicalInstructions}</p>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ExerciseLibrary() {
  // Datos principales relacionales V4
  const [exercises, setExercises] = useState([]);
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);

  // Estados visuales
  const [loading, setLoading] = useState(true);
  const [onlyFavorites, setOnlyFavorites] = useViewState('ejercicios.favoritos', false);
  const [onlyTracked, setOnlyTracked] = useViewState('ejercicios.seguimiento', false); // solo con seguimiento de cargas
  const [selected, setSelected] = useState(() => new Set()); // selección múltiple
  const [detailExercise, setDetailExercise] = useState(null);
  const [detailAutoPlay, setDetailAutoPlay] = useState(false);
  const closeDetail = useCallback(() => setDetailExercise(null), []);
  const openDetail = (ex, autoPlay = false) => {
    setDetailAutoPlay(autoPlay && !!ex.videoUrl);
    setDetailExercise(ex);
  };

  // Filtros
  const [search, setSearch] = useViewState('ejercicios.busqueda', '');
  const [kindFilter, setKindFilter] = useViewState('ejercicios.tipo', 'all');
  const [selectedCatFilter, setSelectedCatFilter] = useViewState('ejercicios.categoria', 'Todas');
  const [selectedSubcatFilter, setSelectedSubcatFilter] = useViewState('ejercicios.subcategoria', 'Todas');
  const [sortOrder, setSortOrder] = useViewState('ejercicios.orden', 'recent');

  // Modales
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingEx, setEditingEx] = useState(null);
  const [showCategories, setShowCategories] = useState(false);

  // Cargar datos
  const [errorMsg, setErrorMsg] = useState(null);

  // Solo la primera carga enseña "Cargando…" (loading empieza en true). Las
  // recargas tras guardar o tocar categorías son silenciosas: antes ponían
  // loading=true, la página entera se sustituía un instante por el aviso de
  // carga y se cerraba cualquier ventana abierta, como la de editar ejercicio.
  async function loadLibraryData() {
    try {
      setErrorMsg(null);
      
      const dbExs = await storage.getExercises();
      const dbCats = await storage.getEntities(KEYS.EX_CATEGORIES);
      const dbSubs = await storage.getEntities(KEYS.EX_SUBCATEGORIES);

      setExercises(dbExs);
      setCategories(sortByName(dbCats));
      setSubcategories(sortByName(dbSubs));

      // Los ejercicios de antes de la fase 8 pasan a Fuerza (solo se añade
      // ese campo). En segundo plano: si falla, siguen contando como Fuerza.
      if (dbExs.some(ex => ex.kind !== 'strength' && ex.kind !== 'cardio')) {
        storage.migrateExerciseKinds(dbExs).catch(err => console.error('No se pudo marcar el tipo de los ejercicios:', err));
      }
    } catch (error) {
      console.error("Error loading library data:", error);
      setErrorMsg(error.message || String(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLibraryData();
  }, []);

  // Favoritos: de cada entrenador, en su perfil (ver useExerciseFavorites).
  const { isFavorite, toggleFavorite } = useExerciseFavorites(exercises);

  const hasActiveFilters = search.trim() !== '' || kindFilter !== 'all' || selectedCatFilter !== 'Todas'
    || selectedSubcatFilter !== 'Todas' || sortOrder !== 'recent' || onlyFavorites || onlyTracked;

  // Limpiar filtros
  const handleClearFilters = () => {
    setSearch('');
    setKindFilter('all');
    setSelectedCatFilter('Todas');
    setSelectedSubcatFilter('Todas');
    setSortOrder('recent');
    setOnlyFavorites(false);
    setOnlyTracked(false);
  };

  const handleToggleFavorite = (e, ex) => {
    e.stopPropagation(); // Evitar abrir el modal de detalle
    toggleFavorite(ex.id);
  };

  // --- CRUD Ejercicio ---
  const handleOpenCreate = () => {
    setEditingEx(null);
    setShowFormModal(true);
  };

  const handleOpenEdit = (e, ex) => {
    e.stopPropagation();
    setEditingEx(ex);
    setShowFormModal(true);
  };

  const handleDeleteExercise = async (e, ex) => {
    e.stopPropagation();
    if (!window.confirm(`¿Seguro que deseas eliminar definitivamente "${ex.name}" de la biblioteca?`)) return;
    try {
      await storage.deleteExercise(ex.id);
      toast.success('Ejercicio eliminado');
      setExercises(prev => prev.filter(item => item.id !== ex.id));
    } catch (err) {
      toast.error(err.message);
    }
  };

  // ── Selección múltiple y seguimiento de cargas ──
  const toggleSelected = (id) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // Activa o quita el seguimiento en los ejercicios de fuerza elegidos (el
  // seguimiento no tiene sentido en cardio: se dejan como están).
  const handleBulkTracking = async (value) => {
    const chosen = exercises.filter(ex => selected.has(ex.id));
    const targets = chosen.filter(ex => exerciseKind(ex) === 'strength' && (ex.trackLoads === true) !== value);
    const skipped = chosen.filter(ex => exerciseKind(ex) !== 'strength').length;
    try {
      await storage.setExercisesTrackLoads(targets.map(ex => ex.id), value);
      setExercises(prev => prev.map(ex => (targets.some(t => t.id === ex.id) ? { ...ex, trackLoads: value } : ex)));
      setSelected(new Set());
      toast.success(`${value ? 'Seguimiento activado' : 'Seguimiento quitado'} en ${targets.length} ${targets.length === 1 ? 'ejercicio' : 'ejercicios'}${skipped ? ` (${skipped} de cardio sin cambios)` : ''}`);
    } catch (err) {
      console.error(err);
      toast.error('No se han podido guardar los cambios.');
    }
  };

  // Opciones de los desplegables de Categoría y Subcategoría
  const { categoryOptions, subcategoryFilter } = useMemo(
    () => buildCategoryFilterOptions(categories, subcategories, selectedCatFilter === 'Todas' ? null : selectedCatFilter),
    [categories, subcategories, selectedCatFilter]
  );

  // Filtrado y Ordenación Relacional
  const filteredExercises = useMemo(() => {
    let result = exercises;

    // 1. Favoritos
    if (onlyFavorites) {
      result = result.filter(ex => isFavorite(ex.id));
    }

    if (onlyTracked) {
      result = result.filter(ex => ex.trackLoads === true);
    }

    // Tipo: Fuerza o Cardio
    if (kindFilter !== 'all') {
      result = result.filter(ex => matchesKindFilter(ex, kindFilter));
    }

    // 2. Filtro Categoría: el ejercicio puede tener varias, basta con que
    // incluya la elegida en el filtro.
    if (selectedCatFilter !== 'Todas') {
      result = result.filter(ex => getExerciseCategoryIds(ex).includes(String(selectedCatFilter)));
    }

    // 3. Filtro Subcategoría (mismo criterio)
    if (selectedSubcatFilter !== 'Todas') {
      result = result.filter(ex => getExerciseSubcategoryIds(ex).includes(String(selectedSubcatFilter)));
    }

    // 7. Buscador
    if (search.trim()) {
      const query = stripAccents(search);
      result = result.filter(ex => {
        const nameMatch = stripAccents(ex.name).includes(query);

        // Buscar nombres correspondientes a los IDs para buscar por categoría
        const catMatch = getExerciseCategoryNames(ex, categories).some(n => stripAccents(n).includes(query));
        const subcatMatch = getExerciseSubcategoryNames(ex, subcategories).some(n => stripAccents(n).includes(query));

        return nameMatch || catMatch || subcatMatch;
      });
    }

    // 8. Ordenación
    const sorted = [...result];
    if (sortOrder === 'name-asc') {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortOrder === 'name-desc') {
      sorted.sort((a, b) => b.name.localeCompare(a.name));
    } else if (sortOrder === 'favorites') {
      sorted.sort((a, b) => (isFavorite(b.id) ? 1 : 0) - (isFavorite(a.id) ? 1 : 0));
    } else if (sortOrder === 'recent') {
      sorted.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }

    return sorted;
  }, [exercises, onlyFavorites, onlyTracked, isFavorite, kindFilter, selectedCatFilter, selectedSubcatFilter, search, sortOrder, categories, subcategories]);

  if (loading) {
    return <div className="el__placeholder"><p>Cargando biblioteca de ejercicios...</p></div>;
  }
  if (errorMsg) {
    return <div className="el__placeholder" style={{color: 'red'}}><p>Error: {errorMsg}</p></div>;
  }

  return (
    <section className="el" aria-label="Biblioteca de Ejercicios">
      
      {/* Cabecera */}
      <PageHeader
        title="Ejercicios"
        actions={
          <>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={() => setShowCategories(true)} title="Crear, renombrar y borrar categorías y subcategorías">
              <Tags size={16} strokeWidth={2} aria-hidden="true" />
              <span className="ph__btn-label">Categorías</span>
            </button>
            <button type="button" className="ph__btn" onClick={handleOpenCreate}>
              <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
              Añadir ejercicio
            </button>
          </>
        }
      />

      {/* Buscador y filtros: todo en una fila y siempre visible (sin
          "filtros avanzados" plegables). En pantallas estrechas se reparte
          en varias líneas dentro de la misma tarjeta. */}
      <div className="el__finder" role="search">
        <div className="el__finder-search">
          <Search className="el__finder-icon" size={18} strokeWidth={2.25} aria-hidden="true" />
          <input
            type="text"
            className="el__finder-input"
            placeholder="Buscar por nombre, categoría o subcategoría…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar ejercicios"
          />
          {search && (
            <button type="button" className="el__finder-clear-search" onClick={() => setSearch('')} aria-label="Borrar búsqueda">
              <X size={16} strokeWidth={2.25} aria-hidden="true" />
            </button>
          )}
        </div>

        <SegmentedControl
          className="el__finder-kind"
          ariaLabel="Tipo de ejercicio"
          options={KIND_FILTER_OPTIONS}
          value={kindFilter}
          onChange={setKindFilter}
        />

        <FilterSelect
          className="el__finder-filter"
          placeholder="Categoría"
          ariaLabel="Filtrar por categoría"
          searchPlaceholder="Buscar categoría…"
          value={selectedCatFilter === 'Todas' ? null : selectedCatFilter}
          options={categoryOptions}
          onChange={v => { setSelectedCatFilter(v == null ? 'Todas' : String(v)); setSelectedSubcatFilter('Todas'); }}
        />

        <FilterSelect
          className="el__finder-filter"
          placeholder="Subcategoría"
          ariaLabel="Filtrar por subcategoría"
          searchPlaceholder="Buscar subcategoría…"
          value={selectedSubcatFilter === 'Todas' ? null : selectedSubcatFilter}
          options={subcategoryFilter.options}
          groups={subcategoryFilter.groups}
          onChange={v => setSelectedSubcatFilter(v == null ? 'Todas' : String(v))}
        />

        <select
          className="el__finder-select"
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value)}
          aria-label="Ordenar"
        >
          <option value="recent">Recientes</option>
          <option value="name-asc">Nombre (A-Z)</option>
          <option value="name-desc">Nombre (Z-A)</option>
          <option value="favorites">Favoritos primero</option>
        </select>

        <button
          type="button"
          className={`el__finder-fav ${onlyFavorites ? 'el__finder-fav--on' : ''}`}
          onClick={() => setOnlyFavorites(v => !v)}
          aria-pressed={onlyFavorites}
          title="Mostrar solo tus ejercicios favoritos"
        >
          <Star size={16} strokeWidth={2.25} fill={onlyFavorites ? 'currentColor' : 'none'} aria-hidden="true" />
          Favoritos
        </button>

        <button
          type="button"
          className={`el__finder-fav ${onlyTracked ? 'el__finder-fav--on' : ''}`}
          onClick={() => setOnlyTracked(v => !v)}
          aria-pressed={onlyTracked}
          title="Mostrar solo los ejercicios con seguimiento de cargas"
        >
          <TrendingUp size={16} strokeWidth={2.25} aria-hidden="true" />
          Con seguimiento
        </button>

        {hasActiveFilters && (
          <button type="button" className="el__finder-reset" onClick={handleClearFilters}>
            Limpiar
          </button>
        )}
      </div>

      <div style={{ marginBottom: '16px', fontSize: '0.8125rem', color: 'var(--gray-400)' }}>
        Mostrando <strong>{filteredExercises.length}</strong> de {exercises.length} ejercicios disponibles.
      </div>

      {selected.size > 0 && (
        <div className="el__bulk" role="region" aria-label="Acciones sobre los ejercicios seleccionados">
          <strong>{selected.size} {selected.size === 1 ? 'seleccionado' : 'seleccionados'}</strong>
          <button type="button" className="el__bulk-link" onClick={() => setSelected(new Set(filteredExercises.map(ex => ex.id)))}>Seleccionar los {filteredExercises.length} mostrados</button>
          <span className="el__bulk-spacer" />
          <button type="button" className="ph__btn" onClick={() => handleBulkTracking(true)}>
            <TrendingUp size={16} strokeWidth={2.25} aria-hidden="true" />
            Activar seguimiento de cargas
          </button>
          <button type="button" className="ph__btn ph__btn--ghost" onClick={() => handleBulkTracking(false)}>Quitar</button>
          <button type="button" className="el__bulk-link" onClick={() => setSelected(new Set())}>Cancelar</button>
        </div>
      )}

      {/* Grid de Tarjetas */}
      {filteredExercises.length === 0 ? (
        <div className="el__empty">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--gray-300)" strokeWidth="1.5" strokeLinecap="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
            <line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/>
          </svg>
          <p>No se encontraron ejercicios en la biblioteca.</p>
          <span>Ajusta los filtros o añade uno nuevo.</span>
        </div>
      ) : (
        <div className="el__grid" role="list">
          {filteredExercises.map(ex => {
            // Debajo del nombre, una sola línea: punto del color de la
            // categoría, la categoría en negrita y las subcategorías en gris
            // separadas por "·". Si no caben todas, se cortan con "+N"; la
            // lista completa está en el detalle.
            // Categorías en el orden en que se eligieron (la primera manda:
            // su color es el del punto).
            const exCats = getExerciseCategoryIds(ex)
              .map(id => categories.find(c => String(c.id) === id))
              .filter(Boolean);
            const catNames = exCats.map(c => c.name);
            const subNames = getExerciseSubcategoryNames(ex, subcategories);
            const catName = catNames.length > 0
              ? catNames[0] + (catNames.length > 1 ? ` +${catNames.length - 1}` : '')
              : 'Sin categoría';
            // En los de cardio, la parte gris de la línea dice qué se puede
            // prescribir ("Tiempo · vatios · cadencia") en vez de las
            // subcategorías (que siguen en el title y en el detalle).
            const cardio = isCardioExercise(ex);
            const shownSubs = cardio ? [cardioMetricsText(ex)] : subNames.slice(0, MAX_CARD_SUBCATEGORIES);
            const hiddenSubs = cardio ? 0 : subNames.length - shownSubs.length;
            const fav = isFavorite(ex.id);

            return (
              <article
                key={ex.id}
                className="el__card"
                onClick={() => openDetail(ex)}
                role="listitem"
              >
                {/* Casilla de selección múltiple */}
                <button
                  type="button"
                  className={`el__card-select ${selected.has(ex.id) ? 'el__card-select--on' : ''}`}
                  onClick={(e) => { e.stopPropagation(); toggleSelected(ex.id); }}
                  aria-label={selected.has(ex.id) ? `Quitar ${ex.name} de la selección` : `Seleccionar ${ex.name}`}
                  aria-pressed={selected.has(ex.id)}
                >
                  {selected.has(ex.id) && <Check size={16} strokeWidth={3} aria-hidden="true" />}
                </button>

                {/* Estrella de favorito */}
                <button
                  type="button"
                  className={`el__card-fav-star ${fav ? 'el__card-fav-star--active' : ''}`}
                  onClick={(e) => handleToggleFavorite(e, ex)}
                  aria-label={fav ? `Quitar ${ex.name} de favoritos` : `Marcar ${ex.name} como favorito`}
                  aria-pressed={fav}
                >
                  <Star size={17} strokeWidth={2.25} fill={fav ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>

                {/* Imagen: un solo clic abre el detalle y, si hay vídeo, lo
                    pone en marcha directamente. */}
                <button
                  type="button"
                  className="el__media-btn"
                  onClick={(e) => { e.stopPropagation(); openDetail(ex, true); }}
                  aria-label={ex.videoUrl ? `Ver el vídeo de ${ex.name}` : `Ver ${ex.name}`}
                >
                  <VideoThumbnail videoUrl={ex.videoUrl} name={ex.name} image={ex.image} />
                </button>

                {/* Contenido */}
                <div className="el__card-content">
                  <h3 className="el__card-title">
                    <button type="button" className="el__card-title-btn" onClick={(e) => { e.stopPropagation(); openDetail(ex); }}>
                      {ex.name}
                    </button>
                    {ex.trackLoads === true && (
                      <TrendingUp className="el__card-track" size={14} strokeWidth={2.25} aria-label="Con seguimiento de cargas" role="img" />
                    )}
                  </h3>

                  <p className="el__card-cats" title={[...catNames, ...subNames, cardio ? `Cardio: ${cardioMetricsText(ex).toLowerCase()}` : ''].filter(Boolean).join(' · ')}>
                    <span className="el__card-cat-bar" style={{ background: categoryColor(exCats[0]?.id, categories) }} aria-hidden="true" />
                    <strong className="el__card-cat">{catName}</strong>
                    {shownSubs.length > 0 && (
                      <span className="el__card-subs">
                        {shownSubs.map(name => ` · ${name}`).join('')}
                      </span>
                    )}
                    {hiddenSubs > 0 && <span className="el__card-more">+{hiddenSubs}</span>}
                  </p>

                  {/* Acciones de administración */}
                  <div className="el__card-admin-actions">
                    <button
                      type="button"
                      className="el__card-admin-btn"
                      onClick={(e) => handleOpenEdit(e, ex)}
                      aria-label={`Editar ${ex.name}`}
                      title="Editar ejercicio"
                    >
                      <Pencil size={14} strokeWidth={2} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="el__card-admin-btn el__card-admin-btn--delete"
                      onClick={(e) => handleDeleteExercise(e, ex)}
                      aria-label={`Eliminar ${ex.name}`}
                      title="Eliminar ejercicio definitivamente"
                    >
                      <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ══ MODAL DE DETALLE DE EJERCICIO (foto/vídeo + descripción) ══ */}
      {detailExercise && (
        <ExerciseDetailModal
          exercise={detailExercise}
          categories={categories}
          subcategories={subcategories}
          favorite={isFavorite(detailExercise.id)}
          onToggleFavorite={() => toggleFavorite(detailExercise.id)}
          autoPlay={detailAutoPlay}
          onEdit={() => { const ex = detailExercise; setDetailExercise(null); setEditingEx(ex); setShowFormModal(true); }}
          onClose={closeDetail}
        />
      )}

      {/* ══ MODAL UNIFICADO: AÑADIR / EDITAR EJERCICIO ════════ */}
      {showFormModal && (
        <ExerciseFormModal
          editingEx={editingEx}
          onClose={() => {
            setShowFormModal(false);
            setEditingEx(null);
          }}
          onSave={loadLibraryData}
        />
      )}

      {/* ══ VENTANA DE CATEGORÍAS (la misma gestión que en Ajustes) ══ */}
      {showCategories && (
        <ExerciseCategoryManager
          onClose={() => setShowCategories(false)}
          onRefresh={loadLibraryData}
        />
      )}

    </section>
  );
}
