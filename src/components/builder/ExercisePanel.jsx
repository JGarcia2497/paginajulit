import { useState, useMemo } from 'react';
import { Search, Tags, Plus, Star, Dumbbell } from 'lucide-react';
import { getYouTubeThumbnail } from '../../utils/youtubeHelpers';
import { getExerciseCategoryIds, getExerciseSubcategoryIds, getExerciseSubcategoryNames } from '../../utils/exerciseCatalog';
import { categoryColor } from '../../utils/categoryColors';
import { buildCategoryFilterOptions } from '../../utils/categoryFilterOptions';
import { KIND_FILTER_OPTIONS, matchesKindFilter, isCardioExercise, cardioMetricsText } from '../../utils/exerciseTypes';
import { useExerciseFavorites } from '../../hooks/useExerciseFavorites';
import FilterSelect from '../ui/FilterSelect';
import SegmentedControl from '../ui/SegmentedControl';
import './Builder.css';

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

export function ExerciseThumb({ image, videoUrl, className = 'bld__thumb' }) {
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


/* Panel de ejercicios (columna izquierda del constructor de sesiones y del
   editor de ciclos): buscador, tipo, categoría, subcategoría, favoritos y la
   lista con el "+" para añadir.
   - `wrapCard(ex, card)`: opcional, para envolver cada tarjeta (el
     constructor la hace arrastrable). Sin él, la tarjeta es la de siempre.
   - `onlyKind`: 'strength' | 'cardio' para ofrecer solo ese tipo (sin el
     selector Todos/Fuerza/Cardio; los ciclos solo llevan fuerza).
   - `addLabel`: texto de ayuda del "+" (a dónde se añade). */
export default function ExercisePanel({
  exercises, categories, subcategories, state, onReload, onAdd, onPreview, onCreate, onManageCategories,
  wrapCard = null, onlyKind = null, addTitle = 'Añadir al bloque seleccionado', addLabel = () => 'Añadir'
}) {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [subcatFilter, setSubcatFilter] = useState('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const { isFavorite } = useExerciseFavorites(exercises);

  const effectiveKind = onlyKind || kindFilter;
  const filteredLibrary = useMemo(() => {
    let result = exercises;
    if (onlyFavorites) result = result.filter(ex => isFavorite(ex.id));
    if (effectiveKind !== 'all') result = result.filter(ex => matchesKindFilter(ex, effectiveKind));
    if (catFilter !== 'all') result = result.filter(ex => getExerciseCategoryIds(ex).includes(String(catFilter)));
    if (subcatFilter !== 'all') result = result.filter(ex => getExerciseSubcategoryIds(ex).includes(String(subcatFilter)));
    if (search.trim()) {
      const query = stripAccents(search);
      result = result.filter(ex => stripAccents(ex.name).includes(query));
    }
    return [...result].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));
  }, [exercises, effectiveKind, catFilter, subcatFilter, search, onlyFavorites, isFavorite]);

  // Opciones de los desplegables de Categoría y Subcategoría (con una
  // categoría elegida, solo sus subcategorías; si no, todas agrupadas).
  const filterOptions = useMemo(
    () => buildCategoryFilterOptions(categories, subcategories, catFilter === 'all' ? null : catFilter),
    [categories, subcategories, catFilter]
  );

  const pool = onlyKind ? exercises.filter(ex => matchesKindFilter(ex, onlyKind)) : exercises;

  const card = (ex, { setNodeRef, listeners, isDragging } = {}) => (
    <li key={ex.id} ref={setNodeRef} {...listeners} className={`bld__lib-card ${isDragging ? 'bld__lib-card--dragging' : ''} ${wrapCard ? '' : 'bld__lib-card--static'}`}>
            {/* Solo la imagen (o su hueco) abre la vista previa, como en los bloques. */}
            <button type="button" className="bld__ex-thumb" onClick={() => onPreview(ex)} aria-label={`Ver ${ex.name}`} title="Ver el ejercicio">
              <ExerciseThumb image={ex.image} videoUrl={ex.videoUrl} className="bld__thumb bld__thumb--lib" />
            </button>
            <div className="bld__lib-info">
              <span className="bld__lib-name">
                {isFavorite(ex.id) && <Star className="bld__lib-star" size={12} strokeWidth={2.25} fill="currentColor" aria-label="Favorito" />}
                {ex.name}
              </span>
              <LibCategoryLine ex={ex} categories={categories} subcategories={subcategories} />
            </div>
            <button type="button" className="bld__add" onClick={() => onAdd(ex)} aria-label={addLabel(ex)} title={addTitle}>
              <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </li>
  );

  return (
  <aside className="bld__lib" aria-labelledby="bld-lib-title">
    <div className="bld__lib-head">
      <h2 id="bld-lib-title" className="bld__lib-title">Ejercicios</h2>
      <div className="bld__lib-actions">
        <button type="button" className="bld__mini-btn" onClick={onManageCategories} title="Categorías de ejercicios" aria-label="Gestionar categorías de ejercicios">
          <Tags size={15} strokeWidth={2} aria-hidden="true" />
        </button>
        <button type="button" className="bld__mini-btn bld__mini-btn--primary" onClick={onCreate}>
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

    {!onlyKind && (
        <SegmentedControl
      size="sm"
      className="bld__lib-kind"
      ariaLabel="Tipo de ejercicio"
      options={KIND_FILTER_OPTIONS}
      value={kindFilter}
      onChange={setKindFilter}
    />
      )}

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
      {state === 'loading' && <li className="bld__lib-state">Cargando ejercicios…</li>}
      {state === 'error' && (
        <li className="bld__lib-state bld__lib-state--error">
          No se pudieron cargar los ejercicios.
          <button type="button" className="bld__mini-btn" onClick={onReload}>Reintentar</button>
        </li>
      )}
      {state === 'ready' && filteredLibrary.length === 0 && (
        <li className="bld__lib-state">{pool.length === 0 ? 'Aún no hay ejercicios: crea el primero.' : onlyFavorites && !pool.some(ex => isFavorite(ex.id)) ? 'Aún no tienes favoritos: márcalos con la estrella en Ejercicios.' : 'Ningún ejercicio coincide con el filtro.'}</li>
      )}
      {state === 'ready' && filteredLibrary.map(ex => (wrapCard ? wrapCard(ex, (p) => card(ex, p)) : card(ex)))}
    </ul>
  </aside>
  );
}
