import { useState, useMemo, useEffect } from 'react';
import { storage, KEYS } from '../services/storage';
import { toast } from '../utils/toast';
import { getYouTubeThumbnail, getYouTubeEmbedUrl, isYouTubeShorts } from '../utils/youtubeHelpers';
import { getExerciseCategoryIds, getExerciseSubcategoryIds, getExerciseCategoryNames, getExerciseSubcategoryNames, sortByName } from '../utils/exerciseCatalog';
import ExerciseFormModal from './ExerciseFormModal';
import GlobalCatalogModal from './GlobalCatalogModal';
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

      {videoUrl && showImg && (
        <div className="el__card-play-overlay" aria-hidden="true">
          <span className="el__card-play-btn">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5v14l11-7z"/>
            </svg>
          </span>
        </div>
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
function ExerciseDetailModal({ exercise, categories, subcategories, onClose }) {
  const [playing, setPlaying] = useState(false);
  const catNames = getExerciseCategoryNames(exercise, categories);
  const subNames = getExerciseSubcategoryNames(exercise, subcategories);
  const exCategoryIds = getExerciseCategoryIds(exercise);

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal el__modal--exercise-detail" onClick={e => e.stopPropagation()}>
        <div className="el__modal-header" style={{ padding: '12px' }}>
          <button className="el__modal-close" onClick={onClose} aria-label="Cerrar detalle">✕</button>
        </div>

        <div className="el__modal-body" style={{ padding: 0 }}>
          {playing && exercise.videoUrl ? (
            <div className={`el__video-aspect ${isYouTubeShorts(exercise.videoUrl) ? 'el__video-aspect--vertical' : ''}`}>
              <iframe
                src={getYouTubeEmbedUrl(exercise.videoUrl)}
                title={`Vídeo de ${exercise.name}`}
                frameBorder="0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <div
              onClick={() => exercise.videoUrl && setPlaying(true)}
              style={{ cursor: exercise.videoUrl ? 'pointer' : 'default' }}
            >
              <VideoThumbnail videoUrl={exercise.videoUrl} name={exercise.name} image={exercise.image} big />
            </div>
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
  const [showFilters, setShowFilters] = useState(false);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [detailExercise, setDetailExercise] = useState(null);

  // Filtros
  const [search, setSearch] = useState('');
  const [selectedCatFilter, setSelectedCatFilter] = useState('Todas');
  const [selectedSubcatFilter, setSelectedSubcatFilter] = useState('Todas');
  const [sortOrder, setSortOrder] = useState('recent');

  // Modales
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingEx, setEditingEx] = useState(null);
  const [showCatalogModal, setShowCatalogModal] = useState(false);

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

  // Limpiar filtros
  const handleClearFilters = () => {
    setSearch('');
    setSelectedCatFilter('Todas');
    setSelectedSubcatFilter('Todas');
    setSortOrder('recent');
  };

  // --- Toggle Favoritos Instantáneo ---
  const handleToggleFavorite = async (e, ex) => {
    e.stopPropagation(); // Evitar abrir el modal de detalle
    const updated = {
      ...ex,
      favorite: !ex.favorite
    };
    // Guardar en persistencia asíncrona
    await storage.saveExercise(updated);
    setExercises(prev => prev.map(item => item.id === ex.id ? updated : item));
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
      result = result.filter(ex => !!ex.favorite);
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
      sorted.sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0));
    } else if (sortOrder === 'recent') {
      sorted.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }

    return sorted;
  }, [exercises, onlyFavorites, selectedCatFilter, selectedSubcatFilter, search, sortOrder, categories, subcategories]);

  if (loading) {
    return <div className="el__placeholder"><p>Cargando biblioteca de ejercicios...</p></div>;
  }
  if (errorMsg) {
    return <div className="el__placeholder" style={{color: 'red'}}><p>Error: {errorMsg}</p></div>;
  }

  return (
    <section className="el" aria-label="Biblioteca de Ejercicios">
      
      {/* Cabecera */}
      <header className="el__header">
        <div className="el__title-group">
          <h1 className="el__title">Biblioteca de Ejercicios</h1>
          <p className="el__subtitle">
            Crea, edita y gestiona el catálogo de ejercicios de fuerza, cardio y movilidad.
          </p>
        </div>

        <div className="el__header-actions">
          <button className="el__btn el__btn--ghost" onClick={() => setShowCatalogModal(true)} title="Gestionar categorías y subcategorías">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>
            </svg>
            Administración de categorías
          </button>
          <button className="el__btn el__btn--primary" onClick={handleOpenCreate} title="Registrar ejercicio nuevo">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            Añadir Ejercicio
          </button>
        </div>
      </header>

      {/* Barra de Filtros */}
      <div className="el__toolbar-container">
        <div className="el__toolbar-main">
          
          {/* Buscador */}
          <div className="el__search-wrap">
            <svg className="el__search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input
              type="text"
              className="el__search-input"
              placeholder="Buscar por nombre, categoría o músculos..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Buscar ejercicios"
            />
            {search && (
              <button className="el__search-clear" onClick={() => setSearch('')} aria-label="Limpiar búsqueda">
                ✕
              </button>
            )}
          </div>

          <button
            className={`el__btn el__btn--ghost el__btn-filter ${showFilters ? 'el__btn-filter--active' : ''}`}
            onClick={() => setShowFilters(!showFilters)}
            aria-expanded={showFilters}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>
            </svg>
            {showFilters ? 'Ocultar Filtros' : 'Filtros avanzados'}
          </button>

          <button
            className={`el__btn el__btn--ghost ${onlyFavorites ? 'el__btn--fav-active' : ''}`}
            onClick={() => setOnlyFavorites(!onlyFavorites)}
            title="Mostrar solo marcados como favoritos"
          >
            ★ Favoritos
          </button>

          <div className="el__select-wrap">
            <select
              className="el__select"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              aria-label="Ordenar listado"
            >
              <option value="recent">Añadidos recientemente</option>
              <option value="name-asc">Nombre (A-Z)</option>
              <option value="name-desc">Nombre (Z-A)</option>
              <option value="favorites">Favoritos Primero</option>
            </select>
          </div>
        </div>

        {/* Filtros Plegables */}
        {showFilters && (
          <div className="el__toolbar-filters">
            {/* Categoría */}
            <div className="el__select-wrap">
              <select className="el__select" value={selectedCatFilter} onChange={e => { setSelectedCatFilter(e.target.value); setSelectedSubcatFilter('Todas'); }}>
                <option value="Todas">Categoría: Todas</option>
                {categories.map(c => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            {/* Subcategoría */}
            <div className="el__select-wrap">
              <select className="el__select" value={selectedSubcatFilter} onChange={(e) => setSelectedSubcatFilter(e.target.value)}>
                <option value="Todas">Subcategoría: Todas</option>
                {subcategories
                  .filter(s => selectedCatFilter === 'Todas' || String(s.categoryId) === String(selectedCatFilter))
                  .map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))
                }
              </select>
            </div>

            {(selectedCatFilter !== 'Todas' || selectedSubcatFilter !== 'Todas') && (
              <button className="el__btn-clear-filters" onClick={handleClearFilters}>
                Limpiar
              </button>
            )}
          </div>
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
            // La tarjeta es estrecha (5 columnas) y no envuelve línea, así
            // que si hay más de una categoría/subcategoría solo se enseña
            // la primera + un "+N"; la lista completa está en el modal de
            // detalle, que sí tiene sitio.
            const exCatIds = getExerciseCategoryIds(ex);
            const catNames = getExerciseCategoryNames(ex, categories);
            const subNames = getExerciseSubcategoryNames(ex, subcategories);
            const catName = catNames.length > 0
              ? catNames[0] + (catNames.length > 1 ? ` +${catNames.length - 1}` : '')
              : 'Sin categoría';
            const subName = subNames.length > 0
              ? subNames[0] + (subNames.length > 1 ? ` +${subNames.length - 1}` : '')
              : '';

            return (
              <article
                key={ex.id}
                className="el__card"
                onClick={() => setDetailExercise(ex)}
                role="listitem"
                style={{ cursor: 'pointer' }}
              >
                {/* Estrella de favorito */}
                <button
                  className={`el__card-fav-star ${ex.favorite ? 'el__card-fav-star--active' : ''}`}
                  onClick={(e) => handleToggleFavorite(e, ex)}
                  aria-label={ex.favorite ? "Quitar de favoritos" : "Marcar como favorito"}
                >
                  ★
                </button>

                {/* Imagen/Miniatura */}
                <VideoThumbnail videoUrl={ex.videoUrl} name={ex.name} image={ex.image} />

                {/* Contenido */}
                <div className="el__card-content">
                  <div className="el__card-badges">
                    <span className={`badge badge--category ${getCategoryBadgeClass(exCatIds[0])}`}>
                      {catName}
                    </span>
                    {subName && (
                      <span className="badge badge--subcategory">
                        {subName}
                      </span>
                    )}
                  </div>

                  <h3 className="el__card-title">{ex.name}</h3>

                  {/* La descripción y las instrucciones técnicas ya no se ven
                      aquí: se han movido al modal de detalle, que se abre al
                      pulsar la tarjeta. Antes de un clic, solo la foto y las
                      categorías dan pistas sobre el ejercicio. */}

                  {/* Acciones de administración */}
                  <div className="el__card-admin-actions">
                    <button
                      className="el__card-admin-btn"
                      onClick={(e) => handleOpenEdit(e, ex)}
                      title="Editar ejercicio"
                    >
                      ✎
                    </button>
                    <button
                      className="el__card-admin-btn el__card-admin-btn--delete"
                      onClick={(e) => handleDeleteExercise(e, ex)}
                      title="Eliminar ejercicio definitivamente"
                    >
                      ✕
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
      {showCatalogModal && (
        <GlobalCatalogModal
          contextKeys={[KEYS.EX_CATEGORIES, KEYS.EX_SUBCATEGORIES]}
          initialActiveKey={KEYS.EX_CATEGORIES}
          title="Administración de categorías"
          onClose={() => setShowCatalogModal(false)}
          onRefresh={loadLibraryData}
        />
      )}

    </section>
  );
}
