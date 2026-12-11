import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Search, Plus, Pencil, Trash2, X, Check, ChevronDown, ChevronsUpDown, Tags } from 'lucide-react';
import { storage, KEYS } from '../services/storage';
import { toast } from '../utils/toast';
import { sortByName, getExerciseCategoryIds, getExerciseSubcategoryIds } from '../utils/exerciseCatalog';
import { categoryColor } from '../utils/categoryColors';
import { overlayCloseProps } from '../utils/overlayClose';
import CategoryMark from './ui/CategoryMark';
import './ExerciseCategoryManager.css';

/* ─── Gestión de categorías y subcategorías de ejercicios ────────
   Rejilla de tarjetas (4 columnas en escritorio), una por categoría, con su
   inicial en su color, el nombre y cuántas subcategorías tiene. Al pulsar
   una tarjeta se despliegan sus subcategorías dentro, con editar, borrar y
   "+ Añadir subcategoría". Así se ven todas de un vistazo con poco scroll.

   Se usa como ventana emergente (Ejercicios y constructor de sesiones) y
   dentro de Ajustes → Catálogos (inline), siempre este mismo componente. */

function normalize(str) {
  return (str || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// Campo de texto pequeño con Guardar/Cancelar para crear o renombrar.
function InlineNameForm({ initial = '', placeholder, submitLabel, onSubmit, onCancel }) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const name = value.trim();
    if (!name || busy) return;
    setBusy(true);
    const ok = await onSubmit(name);
    setBusy(false);
    if (ok !== false) setValue('');
  };

  return (
    <form className="ecm__inline-form" onSubmit={submit} onClick={e => e.stopPropagation()}>
      <input
        ref={inputRef}
        type="text"
        className="ecm__inline-input"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } }}
      />
      <button type="submit" className="ecm__icon-btn ecm__icon-btn--ok" aria-label={submitLabel} title={submitLabel} disabled={!value.trim() || busy}>
        <Check size={15} strokeWidth={2.5} aria-hidden="true" />
      </button>
      <button type="button" className="ecm__icon-btn" onClick={onCancel} aria-label="Cancelar" title="Cancelar">
        <X size={15} strokeWidth={2.25} aria-hidden="true" />
      </button>
    </form>
  );
}

export default function ExerciseCategoryManager({ inline = false, onClose, onRefresh }) {
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const [exercises, setExercises] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(() => new Set());
  // Qué se está editando: { type: 'cat' | 'sub' | 'newSub' | 'newCat', id }
  const [editing, setEditing] = useState(null);
  const searchRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setLoadError('');
      const [cats, subs, exs] = await Promise.all([
        storage.getEntities(KEYS.EX_CATEGORIES),
        storage.getEntities(KEYS.EX_SUBCATEGORIES),
        storage.getExercises()
      ]);
      setCategories(sortByName(cats));
      setSubcategories(sortByName(subs));
      setExercises(exs);
    } catch (err) {
      console.error(err);
      setLoadError('No se pudieron cargar las categorías.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (inline) return undefined;
    // En el móvil no se enfoca el buscador para no abrir el teclado.
    if (window.matchMedia?.('(hover: hover)').matches) searchRef.current?.focus();
    const onKey = e => { if (e.key === 'Escape' && !editing) onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inline, onClose, editing]);

  const afterChange = async () => {
    await load();
    onRefresh?.();
  };

  const subsByCat = useMemo(() => {
    const map = new Map();
    for (const sc of subcategories) {
      const key = String(sc.categoryId);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(sc);
    }
    return map;
  }, [subcategories]);

  // Cuántos ejercicios usan cada categoría / subcategoría (para avisar al borrar).
  const usage = useMemo(() => {
    const cats = new Map();
    const subs = new Map();
    for (const ex of exercises) {
      for (const id of getExerciseCategoryIds(ex)) cats.set(id, (cats.get(id) || 0) + 1);
      for (const id of getExerciseSubcategoryIds(ex)) subs.set(id, (subs.get(id) || 0) + 1);
    }
    return { cats, subs };
  }, [exercises]);

  // Búsqueda: una categoría se muestra si su nombre coincide (con todas sus
  // subcategorías) o si coincide alguna de sus subcategorías (solo esas, y
  // la tarjeta se abre sola para verlas).
  const query = normalize(search);
  const visible = useMemo(() => categories.map(cat => {
    const subs = subsByCat.get(String(cat.id)) || [];
    if (!query) return { cat, subs, matchedSubs: false };
    if (normalize(cat.name).includes(query)) return { cat, subs, matchedSubs: false };
    const matching = subs.filter(sc => normalize(sc.name).includes(query));
    return matching.length > 0 ? { cat, subs: matching, matchedSubs: true } : null;
  }).filter(Boolean), [categories, subsByCat, query]);

  // Número de columnas según el ancho real disponible (no el de la
  // pantalla): 4 en la ventana grande, 2 en anchos medianos y 1 en el móvil.
  const bodyRef = useRef(null);
  const [columnCount, setColumnCount] = useState(4);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      setColumnCount(w >= 860 ? 4 : w >= 440 ? 2 : 1);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Reparto por filas en orden alfabético: 1.ª, 5.ª, 9.ª… en la columna 1;
  // 2.ª, 6.ª… en la 2, etc.
  const columns = useMemo(() => {
    const cols = Array.from({ length: columnCount }, () => []);
    visible.forEach((item, i) => cols[i % columnCount].push(item));
    return cols;
  }, [visible, columnCount]);

  const allExpanded = visible.length > 0 && visible.every(v => expanded.has(String(v.cat.id)));

  const toggle = (id) => {
    setExpanded(prev => {
      const next = new Set(prev);
      const key = String(id);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const toggleAll = () => {
    setExpanded(allExpanded ? new Set() : new Set(visible.map(v => String(v.cat.id))));
  };

  // ── Altas, cambios y bajas ──
  const nameTaken = (list, name, exceptId = null) =>
    list.some(item => normalize(item.name) === normalize(name) && String(item.id) !== String(exceptId));

  const createCategory = async (name) => {
    if (nameTaken(categories, name)) { toast.error(`Ya existe la categoría "${name}".`); return false; }
    try {
      const saved = await storage.saveEntity(KEYS.EX_CATEGORIES, { name });
      toast.success('Categoría creada');
      setEditing(null);
      setExpanded(prev => new Set(prev).add(String(saved.id)));
      await afterChange();
    } catch (err) {
      toast.error(err.message || 'No se pudo crear la categoría.');
      return false;
    }
  };

  const renameCategory = async (cat, name) => {
    if (nameTaken(categories, name, cat.id)) { toast.error(`Ya existe la categoría "${name}".`); return false; }
    try {
      await storage.saveEntity(KEYS.EX_CATEGORIES, { ...cat, name });
      toast.success('Categoría renombrada');
      setEditing(null);
      await afterChange();
    } catch (err) {
      toast.error(err.message || 'No se pudo renombrar.');
      return false;
    }
  };

  const deleteCategory = async (cat) => {
    const inUse = usage.cats.get(String(cat.id)) || 0;
    if (inUse > 0) {
      toast.error(`"${cat.name}" la usan ${inUse} ejercicio${inUse === 1 ? '' : 's'}. Cámbiales la categoría antes de borrarla.`);
      return;
    }
    const subs = subsByCat.get(String(cat.id)) || [];
    const subsInUse = subs.filter(sc => (usage.subs.get(String(sc.id)) || 0) > 0);
    if (subsInUse.length > 0) {
      toast.error(`Alguna subcategoría de "${cat.name}" está en uso (${subsInUse.map(s => s.name).join(', ')}).`);
      return;
    }
    const extra = subs.length > 0 ? `\nTambién se borrarán sus ${subs.length} subcategoría${subs.length === 1 ? '' : 's'}.` : '';
    if (!window.confirm(`¿Borrar la categoría "${cat.name}"?${extra}`)) return;
    try {
      for (const sc of subs) await storage.deleteEntity(KEYS.EX_SUBCATEGORIES, sc.id);
      await storage.deleteEntity(KEYS.EX_CATEGORIES, cat.id);
      toast.success('Categoría borrada');
      await afterChange();
    } catch (err) {
      toast.error(err.message || 'No se pudo borrar.');
    }
  };

  const createSubcategory = async (cat, name) => {
    const siblings = subsByCat.get(String(cat.id)) || [];
    if (nameTaken(siblings, name)) { toast.error(`"${cat.name}" ya tiene la subcategoría "${name}".`); return false; }
    try {
      await storage.saveEntity(KEYS.EX_SUBCATEGORIES, { name, categoryId: String(cat.id) });
      toast.success('Subcategoría añadida');
      // Se queda abierto el campo para añadir varias seguidas.
      await afterChange();
    } catch (err) {
      toast.error(err.message || 'No se pudo añadir.');
      return false;
    }
  };

  const renameSubcategory = async (sc, name) => {
    const siblings = subsByCat.get(String(sc.categoryId)) || [];
    if (nameTaken(siblings, name, sc.id)) { toast.error(`Ya existe la subcategoría "${name}".`); return false; }
    try {
      await storage.saveEntity(KEYS.EX_SUBCATEGORIES, { ...sc, name });
      toast.success('Subcategoría renombrada');
      setEditing(null);
      await afterChange();
    } catch (err) {
      toast.error(err.message || 'No se pudo renombrar.');
      return false;
    }
  };

  const deleteSubcategory = async (sc) => {
    const inUse = usage.subs.get(String(sc.id)) || 0;
    if (inUse > 0) {
      toast.error(`"${sc.name}" la usan ${inUse} ejercicio${inUse === 1 ? '' : 's'}. Quítasela antes de borrarla.`);
      return;
    }
    if (!window.confirm(`¿Borrar la subcategoría "${sc.name}"?`)) return;
    try {
      await storage.deleteEntity(KEYS.EX_SUBCATEGORIES, sc.id);
      toast.success('Subcategoría borrada');
      await afterChange();
    } catch (err) {
      toast.error(err.message || 'No se pudo borrar.');
    }
  };

  const isEditing = (type, id) => editing?.type === type && String(editing.id) === String(id);

  const totalSubs = subcategories.length;

  const renderCard = ({ cat, subs, matchedSubs }) => {
    const key = String(cat.id);
    const open = expanded.has(key) || matchedSubs;
    const color = categoryColor(cat.id, categories);
    const allSubsCount = (subsByCat.get(key) || []).length;

    return (
      <li key={cat.id} className={`ecm__card ${open ? 'ecm__card--open' : ''}`} style={{ '--cat-color': color }}>
        {isEditing('cat', cat.id) ? (
          <div className="ecm__card-head ecm__card-head--editing">
            <span className="ecm__initial" aria-hidden="true">{(cat.name || '?').charAt(0).toUpperCase()}</span>
            <InlineNameForm
              initial={cat.name}
              placeholder="Nombre de la categoría"
              submitLabel="Guardar nombre"
              onSubmit={(name) => renameCategory(cat, name)}
              onCancel={() => setEditing(null)}
            />
          </div>
        ) : (
          <div className="ecm__card-head">
            <button
              type="button"
              className="ecm__card-toggle"
              onClick={() => toggle(cat.id)}
              aria-expanded={open}
              aria-controls={`ecm-subs-${key}`}
            >
              <span className="ecm__initial" aria-hidden="true">{(cat.name || '?').charAt(0).toUpperCase()}</span>
              <span className="ecm__card-text">
                <CategoryMark className="ecm__card-name" color={color} title={cat.name}>{cat.name}</CategoryMark>
                <span className="ecm__card-meta">
                  {allSubsCount} subcategoría{allSubsCount === 1 ? '' : 's'}
                </span>
              </span>
              <ChevronDown className="ecm__chevron" size={16} strokeWidth={2.25} aria-hidden="true" />
            </button>
            <div className="ecm__card-actions">
              <button type="button" className="ecm__icon-btn" onClick={() => setEditing({ type: 'cat', id: cat.id })} aria-label={`Renombrar ${cat.name}`} title="Renombrar">
                <Pencil size={14} strokeWidth={2} aria-hidden="true" />
              </button>
              <button type="button" className="ecm__icon-btn ecm__icon-btn--danger" onClick={() => deleteCategory(cat)} aria-label={`Borrar ${cat.name}`} title="Borrar">
                <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {open && (
          <div id={`ecm-subs-${key}`} className="ecm__subs">
            {subs.length === 0 && !isEditing('newSub', cat.id) && (
              <p className="ecm__subs-empty">Sin subcategorías.</p>
            )}
            <ul className="ecm__sub-list" role="list">
              {subs.map(sc => (
                <li key={sc.id} className="ecm__sub">
                  {isEditing('sub', sc.id) ? (
                    <InlineNameForm
                      initial={sc.name}
                      placeholder="Nombre de la subcategoría"
                      submitLabel="Guardar nombre"
                      onSubmit={(name) => renameSubcategory(sc, name)}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <>
                      <span className="ecm__sub-name">{sc.name}</span>
                      <span className="ecm__sub-actions">
                        <button type="button" className="ecm__icon-btn ecm__icon-btn--sm" onClick={() => setEditing({ type: 'sub', id: sc.id })} aria-label={`Renombrar ${sc.name}`} title="Renombrar">
                          <Pencil size={13} strokeWidth={2} aria-hidden="true" />
                        </button>
                        <button type="button" className="ecm__icon-btn ecm__icon-btn--sm ecm__icon-btn--danger" onClick={() => deleteSubcategory(sc)} aria-label={`Borrar ${sc.name}`} title="Borrar">
                          <Trash2 size={13} strokeWidth={2} aria-hidden="true" />
                        </button>
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
            {isEditing('newSub', cat.id) ? (
              <InlineNameForm
                placeholder="Nueva subcategoría"
                submitLabel="Añadir subcategoría"
                onSubmit={(name) => createSubcategory(cat, name)}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <button type="button" className="ecm__add-sub" onClick={() => setEditing({ type: 'newSub', id: cat.id })}>
                <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
                Añadir subcategoría
              </button>
            )}
          </div>
        )}
      </li>
    );
  };


  const content = (
    <>
      <div className="ecm__head">
        <div className="ecm__title-wrap">
          {!inline && (
            <h2 id="ecm-title" className="ecm__title">
              <Tags size={18} strokeWidth={2.25} aria-hidden="true" />
              Categorías de ejercicios
            </h2>
          )}
          <p className="ecm__count">
            {categories.length} categoría{categories.length === 1 ? '' : 's'} · {totalSubs} subcategoría{totalSubs === 1 ? '' : 's'}
          </p>
        </div>
        {!inline && (
          <button type="button" className="ecm__close" onClick={onClose} aria-label="Cerrar">
            <X size={20} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="ecm__toolbar">
        <div className="ecm__search">
          <Search size={16} strokeWidth={2.25} aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar categoría o subcategoría…"
            aria-label="Buscar categoría o subcategoría"
          />
        </div>
        <button type="button" className="ecm__btn ecm__btn--ghost" onClick={toggleAll} disabled={visible.length === 0} aria-pressed={allExpanded}>
          <ChevronsUpDown size={15} strokeWidth={2.25} aria-hidden="true" />
          {allExpanded ? 'Plegar todas' : 'Desplegar todas'}
        </button>
        <button type="button" className="ecm__btn ecm__btn--primary" onClick={() => setEditing({ type: 'newCat', id: 'new' })}>
          <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
          Nueva categoría
        </button>
      </div>

      <div className="ecm__body" ref={bodyRef}>
        {loading && <p className="ecm__state">Cargando categorías…</p>}
        {loadError && (
          <p className="ecm__state ecm__state--error">
            {loadError} <button type="button" className="ecm__link" onClick={load}>Reintentar</button>
          </p>
        )}

        {!loading && !loadError && (
          <>
          {editing?.type === 'newCat' && (
            <div className="ecm__card ecm__card--new">
              <InlineNameForm
                placeholder="Nombre de la categoría"
                submitLabel="Crear categoría"
                onSubmit={createCategory}
                onCancel={() => setEditing(null)}
              />
            </div>
          )}
          {/* Columnas independientes: cada una apila sus tarjetas, así que al
              desplegar una solo bajan las de debajo en su misma columna. */}
          <ul className="ecm__cols" role="list" style={{ '--ecm-cols': columnCount }}>

            {columns.map((col, ci) => (
              <li key={ci} className="ecm__col">
                <ul className="ecm__col-list" role="list">
                  {col.map(renderCard)}
                </ul>
              </li>
            ))}

          </ul>
          {visible.length === 0 && editing?.type !== 'newCat' && (
            <p className="ecm__state">
              {query ? `Nada coincide con "${search.trim()}".` : 'Aún no hay categorías. Crea la primera con "Nueva categoría".'}
            </p>
          )}
          </>
        )}
      </div>
    </>
  );

  if (inline) {
    return <section className="ecm ecm--inline" aria-label="Categorías de ejercicios">{content}</section>;
  }

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="ecm-title" {...overlayCloseProps(() => onClose?.())}>
      <div className="el__modal modal--wide ecm" onClick={e => e.stopPropagation()}>
        {content}
      </div>
    </div>
  );
}
