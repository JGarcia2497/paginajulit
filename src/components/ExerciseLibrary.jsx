import { useState, useMemo, useEffect } from 'react';
import { storage, KEYS } from '../services/storage';
import { toast } from '../utils/toast';
import { getYouTubeThumbnail, getYouTubeEmbedUrl, isYouTubeShorts } from '../utils/youtubeHelpers';
import { getExerciseCategoryIds, getExerciseSubcategoryIds, getExerciseCategoryNames, getExerciseSubcategoryNames, sortByName } from '../utils/exerciseCatalog';
import ExerciseFormModal from './ExerciseFormModal';
import { useNavigate } from 'react-router-dom';
import { Tags, Plus, Search, Star, X, Play, Pencil, Trash2 } from 'lucide-react';
import { categoryColor } from '../utils/categoryColors';
import { useExerciseFavorites } from '../hooks/useExerciseFavorites';
import PageHeader from './ui/PageHeader';
import { catalogPath } from '../utils/catalogLinks';
import './ExerciseLibrary.css';
import { overlayCloseProps } from '../utils/overlayClose';

/* ─── Helpers ─────────────────────────────────────────────── */

function stripAccents(str) {
  if (!str) return '';
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function getCategoryBadgeClass(categoryId) {
  const map = {
    1: 'badge--blue',  // Tren Superior
    2: 'badge--green', // Tren Inferior
    3: 'badge--amber'  // Core
  };
  return map[categoryId] || 'badge--default';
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
   Al abrir solo se ve la foto/miniatura y las categorías (lo que ya se veía
   en la tarjeta); la descripción y las instrucciones técnicas, antes
   siempre visibles en la tarjeta, ahora solo aparecen aquí. Si hay vídeo,
   se reproduce dentro del propio modal al pulsar sobre la miniatura, en vez
   de saltar a un modal aparte. */
function ExerciseDetailModal({ exercise, categories, subcategories, favorite, onToggleFavorite, onClose, autoPlay = false }) {
  // Si se abrió pulsando la imagen o ▶ de la tarjeta, el vídeo arranca ya.
  const [playing, setPlaying] = useState(autoPlay && !!exercise.videoUrl);
  const catNames = getExerciseCategoryNames(exercise, categories);
  const subNames = getExerciseSubcategoryNames(exercise, subcategories);
  const exCategoryIds = getExerciseCategoryIds(exercise);

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal el__modal--exercise-detail" onClick={e => e.stopPropagation()}>
        <div className="el__modal-header" style={{ padding: '12px' }}>
          <button
            type="button"
            className={`el__detail-fav ${favorite ? 'el__detail-fav--on' : ''}`}
            onClick={onToggleFavorite}
            aria-pressed={favorite}
          >
            <Star size={16} strokeWidth={2.25} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" />
            {favorite ? 'En favoritos' : 'Añadir a favoritos'}
          </button>
          <button className="el__modal-close" onClick={onClose} aria-label="Cerrar detalle">✕</button>
        </div>

        <div className="el__modal-body" style={{ padding: 0 }}>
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
          ) : (
            exercise.videoUrl ? (
              <button type="button" className="el__media-btn" onClick={() => setPlaying(true)} aria-label={`Reproducir el vídeo de ${exercise.name}`}>
                <VideoThumbnail videoUrl={exercise.videoUrl} name={exercise.name} image={exercise.image} big />
              </button>
            ) : (
              <VideoThumbnail videoUrl={exercise.videoUrl} name={exercise.name} image={exercise.image} big />
            )
          )}

          <div className="el__card-content">
            {/* Aquí sí caben todas: a diferencia de la tarjeta de la
                rejilla, este modal tiene sitio de sobra para envolver
                varias categorías/subcategorías en más de una línea. */}
            <div className="el__card-badges el__card-badges--wrap">
              {catNames.length > 0 ? catNames.map((name, i) => (
                <span key={`cat-${i}`} className={`badge badge--category ${getCategoryBadgeClass(exCategoryIds[i])}`}>{name}</span>
              )) : (
                <span className="badge badge--category badge--default">Sin categoría</span>
              )}
              {subNames.map((name, i) => (
                <span key={`sub-${i}`} className="badge badge--subcategory">{name}</span>
              ))}
            </div>

            <h3 className="el__card-title">{exercise.name}</h3>
            <p className="el__card-desc" style={{ WebkitLineClamp: 'unset' }}>
              {exercise.description || 'Sin descripción.'}
            </p>

            {exercise.technicalInstructions && (
              <div style={{ marginTop: '8px', fontSize: '0.8125rem', color: 'var(--gray-400)', borderLeft: '2px solid var(--gray-200)', paddingLeft: '8px' }}>
                <strong>Instrucciones:</strong> {exercise.technicalInstructions}
              </div>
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
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [detailExercise, setDetailExercise] = useState(null);
  const [detailAutoPlay, setDetailAutoPlay] = useState(false);
  const openDetail = (ex, autoPlay = false) => {
    setDetailAutoPlay(autoPlay && !!ex.videoUrl);
    setDetailExercise(ex);
  };

  // Filtros
  const [search, setSearch] = useState('');
  const [selectedCatFilter, setSelectedCatFilter] = useState('Todas');
  const [selectedSubcatFilter, setSelectedSubcatFilter] = useState('Todas');
  const [sortOrder, setSortOrder] = useState('recent');

  // Modales
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingEx, setEditingEx] = useState(null);
  const navigate = useNavigate();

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

  const hasActiveFilters = search.trim() !== '' || selectedCatFilter !== 'Todas'
    || selectedSubcatFilter !== 'Todas' || sortOrder !== 'recent' || onlyFavorites;

  // Limpiar filtros
  const handleClearFilters = () => {
    setSearch('');
    setSelectedCatFilter('Todas');
    setSelectedSubcatFilter('Todas');
    setSortOrder('recent');
    setOnlyFavorites(false);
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

  // Filtrado y Ordenación Relacional
  const filteredExercises = useMemo(() => {
    let result = exercises;

    // 1. Favoritos
    if (onlyFavorites) {
      result = result.filter(ex => isFavorite(ex.id));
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
  }, [exercises, onlyFavorites, isFavorite, selectedCatFilter, selectedSubcatFilter, search, sortOrder, categories, subcategories]);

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
        subtitle="Crea, edita y gestiona el catálogo de ejercicios de fuerza, cardio y movilidad."
        actions={
          <>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={() => navigate(catalogPath('ejercicios'))} title="Gestionar categorías y subcategorías en Ajustes → Catálogos">
              <Tags size={16} strokeWidth={2} aria-hidden="true" />
              Categorías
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
          <Search className="el__finder-icon" size={20} strokeWidth={2.25} aria-hidden="true" />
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

        <select
          className="el__finder-select"
          value={selectedCatFilter}
          onChange={e => { setSelectedCatFilter(e.target.value); setSelectedSubcatFilter('Todas'); }}
          aria-label="Filtrar por categoría"
        >
          <option value="Todas">Categoría</option>
          {categories.map(c => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>

        <select
          className="el__finder-select"
          value={selectedSubcatFilter}
          onChange={(e) => setSelectedSubcatFilter(e.target.value)}
          aria-label="Filtrar por subcategoría"
        >
          <option value="Todas">Subcategoría</option>
          {subcategories
            .filter(s => selectedCatFilter === 'Todas' || String(s.categoryId) === String(selectedCatFilter))
            .map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))
          }
        </select>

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

        {hasActiveFilters && (
          <button type="button" className="el__finder-reset" onClick={handleClearFilters}>
            Limpiar
          </button>
        )}
      </div>

      <div style={{ marginBottom: '16px', fontSize: '0.8125rem', color: 'var(--gray-400)' }}>
        Mostrando <strong>{filteredExercises.length}</strong> de {exercises.length} ejercicios disponibles.
      </div>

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
            const shownSubs = subNames.slice(0, MAX_CARD_SUBCATEGORIES);
            const hiddenSubs = subNames.length - shownSubs.length;
            const fav = isFavorite(ex.id);

            return (
              <article
                key={ex.id}
                className="el__card"
                onClick={() => openDetail(ex)}
                role="listitem"
              >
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
                  </h3>

                  <p className="el__card-cats" title={[...catNames, ...subNames].join(' · ')}>
                    <span className="el__card-cat-dot" style={{ background: categoryColor(exCats[0]?.id, categories) }} aria-hidden="true" />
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
          onClose={() => setDetailExercise(null)}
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

      {/* ══ MODAL GLOBAL DE CATÁLOGOS CONTEXTUAL ══════════════ */}

    </section>
  );
}
