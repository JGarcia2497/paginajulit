import { useState, useEffect, useMemo } from 'react';
import { storage } from '../services/storage';
import { toast } from '../utils/toast';
import { useNavigate } from 'react-router-dom';
import { Tags, Plus, Search, LayoutGrid, Rows3, PanelLeftOpen, Pencil, Copy, Trash2, User } from 'lucide-react';
import WorkoutFolders from './WorkoutFolders';
import PageHeader from './ui/PageHeader';
import TrainingTabs from './TrainingTabs';
import CycleBuilderView from './CycleBuilderView';
import { workoutTagChips } from '../utils/workoutTags';
import { useStoredState } from '../hooks/useStoredState';
import { useViewState } from '../hooks/useViewState';
import { useBuilderRoute } from '../hooks/useBuilderRoute';
import { useRowSelection } from '../hooks/useRowSelection';
import { catalogPath } from '../utils/catalogLinks';
import { loadGroupCatalog, getTagIds, workoutTaggedWith, groupDisplayName } from '../utils/clientGroups';
import { buildFolderSections } from '../utils/folderSections';
import { normalizeCycle, totalOccurrences } from '../utils/cycles';
import './WorkoutManager.css';
import './WorkoutList.css';

function stripAccents(str) {
  if (!str) return '';
  return str.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const PAGE_SIZE = 24;

/* Entrenamientos › Ciclos: lista de ciclos con el mismo formato que la de
   sesiones (tarjetas o filas, panel de grupos y etiquetas suaves). Un ciclo
   se asigna desde el bloque "Ciclo" de una sesión (ver WorkoutBuilderView). */
export default function CycleManager() {
  const navigate = useNavigate();
  const [cycles, setCycles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const { builder, openNew, openEdit, close: closeBuilder } = useBuilderRoute('/coach/workouts/cycles', storage.getCycleById, 'Ese ciclo ya no existe.');
  const [search, setSearch] = useViewState('ciclos.busqueda', '');
  const [sortOrder, setSortOrder] = useViewState('ciclos.orden', 'recent');
  const [showAll, setShowAll] = useViewState('ciclos.todos', false);
  const { selectedIds, setSelectedIds, bind } = useRowSelection();

  const [view, setView] = useStoredState('julit.ciclos.vista', 'grid');
  const [openFolders, setOpenFolders] = useStoredState('julit.ciclos.gruposAbiertos', {});
  const [foldersCollapsed, setFoldersCollapsed] = useStoredState('julit.ciclos.panelPlegado', false);

  const [groups, setGroups] = useState([]);
  const [subgroups, setSubgroups] = useState([]);
  const [clients, setClients] = useState([]);
  const [folder, setFolder] = useViewState('ciclos.grupo', 'all');

  async function loadData() {
    try {
      setErrorMsg(null);
      const [dbCycles, groupCatalog, dbClients] = await Promise.all([
        storage.getCycles(),
        loadGroupCatalog(),
        storage.getClients()
      ]);
      setCycles(dbCycles.map(normalizeCycle).map((c, i) => ({ ...dbCycles[i], ...c })));
      setGroups(groupCatalog.groups);
      setSubgroups(groupCatalog.subgroups);
      setClients(dbClients);
    } catch (error) {
      console.error('Error cargando los ciclos:', error);
      setErrorMsg(error.message || String(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadData(); }, []);

  const handleDuplicate = async (c) => {
    try {
      const copy = await storage.duplicateCycle(c.id);
      setCycles(prev => [copy, ...prev]);
      toast.success('Ciclo duplicado');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (c) => {
    if (!window.confirm(`¿Eliminar el ciclo "${c.name}"? Las sesiones ya asignadas conservan su contenido, pero las plantillas que lo usan perderán el bloque.`)) return;
    try {
      await storage.deleteCycle(c.id);
      setCycles(prev => prev.filter(x => x.id !== c.id));
      setSelectedIds(prev => prev.filter(id => id !== c.id));
      toast.success('Ciclo eliminado');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleBulkDelete = async () => {
    const count = selectedIds.length;
    if (count === 0) return;
    if (!window.confirm(`¿Eliminar ${count} ciclo${count === 1 ? '' : 's'}? Las sesiones ya asignadas conservan su contenido.`)) return;
    try {
      await Promise.all(selectedIds.map(id => storage.deleteCycle(id)));
      const ids = new Set(selectedIds);
      setCycles(prev => prev.filter(c => !ids.has(c.id)));
      setSelectedIds([]);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const clientFullName = (id) => {
    const c = clients.find(cl => String(cl.id) === String(id));
    return c ? `${c.firstName} ${c.lastName}` : null;
  };

  const inFolder = (c, key) => {
    if (key === 'none') {
      const t = getTagIds(c);
      return t.groupIds.length === 0 && t.subgroupIds.length === 0 && t.clientIds.length === 0;
    }
    if (key.startsWith('g:')) return workoutTaggedWith(c, key.slice(2), subgroups);
    if (key.startsWith('c:')) return getTagIds(c).clientIds.includes(key.slice(2));
    return true;
  };

  const folderSections = useMemo(
    () => buildFolderSections(cycles, groups, subgroups, clients),
    [cycles, groups, subgroups, clients]
  );

  const folderLabel = (() => {
    if (folder === 'all') return 'Todos los ciclos';
    if (folder === 'none') return 'Sin etiquetar';
    if (folder.startsWith('c:')) return clientFullName(folder.slice(2)) || 'Cliente';
    return groupDisplayName(folder.slice(2), groups, subgroups) || 'Grupo';
  })();

  const filtered = useMemo(() => {
    let result = cycles;
    if (folder !== 'all') result = result.filter(c => inFolder(c, folder));
    if (search.trim()) {
      const q = stripAccents(search);
      result = result.filter(c => stripAccents(c.name).includes(q) || stripAccents(c.description).includes(q) || stripAccents(c.objective).includes(q));
    }
    const sorted = [...result];
    if (sortOrder === 'name') sorted.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));
    else {
      const field = sortOrder === 'updated' ? 'updatedAt' : 'createdAt';
      sorted.sort((a, b) => new Date(b[field] || 0) - new Date(a[field] || 0));
    }
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cycles, search, sortOrder, folder, subgroups]);

  const visible = showAll ? filtered : filtered.slice(0, PAGE_SIZE);
  const allVisibleSelected = visible.length > 0 && visible.every(c => selectedIds.includes(c.id));
  const { rowProps, checkProps } = bind(visible);

  if (builder?.loading) return <p className="wl__state" role="status">Abriendo el ciclo…</p>;
  if (builder) {
    return (
      <CycleBuilderView
        key={builder.key}
        editingCycle={builder.item}
        onClose={closeBuilder}
        onSave={loadData}
      />
    );
  }

  const renderItem = (c) => {
    const chips = workoutTagChips(c, groups, subgroups, clients);
    const selected = selectedIds.includes(c.id);
    const structure = `${c.weeks} sem. × ${c.perWeek} · ${totalOccurrences(c)} apariciones`;
    return (
      <li key={c.id} className={`wl__item ${selected ? 'wl__item--selected' : ''}`} {...rowProps(c.id)}>
        <div className="wl__cell wl__cell--main">
          <input
            type="checkbox"
            className="wl__check"
            {...checkProps(c.id)}
            aria-label={`Seleccionar ${c.name}`}
          />
          <div className="wl__main-text">
            <div className="wl__name-row">
              <button type="button" className="wl__name" onClick={() => openEdit(c.id)}>
                {c.name || 'Sin nombre'}
              </button>
            </div>
            {chips.length === 0 && view === 'grid' && <div className="wl__chips" aria-hidden="true" />}
            {chips.length > 0 && (
              <div className="gp__chips wl__chips">
                {chips.map(t => (
                  <span key={t.key} className={`gp__chip ${t.kind === 'client' ? 'gp__chip--client' : ''}`} title={t.title}>
                    {t.kind === 'client' && <User size={11} strokeWidth={2} aria-hidden="true" />}
                    {t.name}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
        <p className={`wl__cell wl__desc ${c.description || c.objective ? '' : 'wl__desc--empty'}`}>
          {c.objective || c.description || 'Sin descripción'}
        </p>
        <p className="wl__cell wl__date">{structure}</p>
        <div className="wl__cell wl__actions">
          <button type="button" className="wl__btn wl__btn--primary" onClick={() => openEdit(c.id)}>
            <Pencil size={14} strokeWidth={2} aria-hidden="true" />
            Editar
          </button>
          <button type="button" className="wl__btn" onClick={() => handleDuplicate(c)} title="Crear una copia de este ciclo">
            <Copy size={14} strokeWidth={2} aria-hidden="true" />
            Duplicar
          </button>
          <div className="wl__extra">
            <button type="button" className="wl__btn wl__btn--icon wl__btn--danger" onClick={() => handleDelete(c)} title="Eliminar definitivamente" aria-label={`Eliminar ${c.name}`}>
              <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </li>
    );
  };

  return (
    <section className="cm wl-page" aria-label="Entrenamientos: ciclos">
      <PageHeader
        title="Entrenamientos"
        actions={
          <>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={() => navigate(catalogPath('grupos'))} title="Gestionar grupos y subgrupos en Ajustes → Catálogos">
              <Tags size={16} strokeWidth={2} aria-hidden="true" />
              <span className="ph__btn-label">Grupos</span>
            </button>
            <button type="button" className="ph__btn" onClick={() => openNew()}>
              <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
              Crear ciclo
            </button>
          </>
        }
      >
        <TrainingTabs />
        <div className="ph__search">
          <Search size={16} strokeWidth={2} aria-hidden="true" />
          <input
            type="search"
            placeholder="Buscar ciclo por nombre u objetivo…"
            value={search}
            onChange={e => { setSearch(e.target.value); setShowAll(false); }}
            aria-label="Buscar ciclos"
          />
        </div>
      </PageHeader>

      {loading ? (
        <p className="wl__state" role="status">Cargando ciclos…</p>
      ) : errorMsg ? (
        <div className="wl__state wl__state--error" role="alert">
          <p>No se pudieron cargar los ciclos: {errorMsg}</p>
          <button type="button" className="wl__btn" onClick={loadData}>Reintentar</button>
        </div>
      ) : (
        <div className={`wl__layout ${foldersCollapsed ? 'wl__layout--collapsed' : ''}`}>
          {!foldersCollapsed && (
            <WorkoutFolders
              sections={folderSections}
              folder={folder}
              onSelect={(key) => { setFolder(key); setShowAll(false); }}
              open={openFolders}
              onToggle={(id) => setOpenFolders(prev => ({ ...prev, [id]: !prev[id] }))}
              onCollapse={() => setFoldersCollapsed(true)}
            />
          )}

          <div className="wl__main">
            <div className="wl__toolbar">
              {foldersCollapsed && (
                <button type="button" className="wl__btn" onClick={() => setFoldersCollapsed(false)} aria-label="Mostrar el panel de grupos">
                  <PanelLeftOpen size={15} strokeWidth={2} aria-hidden="true" />
                  Grupos
                </button>
              )}
              <p className="wl__count" aria-live="polite">
                <strong>{folderLabel}</strong> · {filtered.length} ciclo{filtered.length === 1 ? '' : 's'}
              </p>

              {selectedIds.length > 0 && (
                <div className="wl__bulk">
                  <span>{selectedIds.length} seleccionado{selectedIds.length === 1 ? '' : 's'}</span>
                  <button type="button" className="wl__btn wl__btn--danger" onClick={handleBulkDelete}>
                    Eliminar seleccionados
                  </button>
                </div>
              )}

              <div className="wl__tools">
                <label className="wl__select-all">
                  <input type="checkbox" checked={allVisibleSelected} onChange={() => setSelectedIds(allVisibleSelected ? [] : visible.map(c => c.id))} />
                  Seleccionar todos
                </label>
                <select className="wl__sort" value={sortOrder} onChange={e => setSortOrder(e.target.value)} aria-label="Ordenar ciclos">
                  <option value="recent">Más recientes</option>
                  <option value="name">Alfabético (A-Z)</option>
                  <option value="updated">Últimos modificados</option>
                </select>
                <div className="wl__views" role="group" aria-label="Vista de la lista">
                  <button type="button" className={`wl__view ${view === 'grid' ? 'wl__view--active' : ''}`} aria-pressed={view === 'grid'} onClick={() => setView('grid')} title="Vista en tarjetas">
                    <LayoutGrid size={16} strokeWidth={2} aria-hidden="true" />
                    <span className="sr-only">Tarjetas</span>
                  </button>
                  <button type="button" className={`wl__view ${view === 'rows' ? 'wl__view--active' : ''}`} aria-pressed={view === 'rows'} onClick={() => setView('rows')} title="Vista en filas">
                    <Rows3 size={16} strokeWidth={2} aria-hidden="true" />
                    <span className="sr-only">Filas</span>
                  </button>
                </div>
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="wl__empty">
                <p>{cycles.length === 0 ? 'Todavía no hay ciclos.' : 'No hay ciclos con este filtro.'}</p>
                <span>{cycles.length === 0 ? 'Crea el primero con "Crear ciclo".' : 'Prueba con otro grupo o cambia la búsqueda.'}</span>
              </div>
            ) : (
              <>
                {view === 'rows' && (
                  <div className="wl__rows-head" aria-hidden="true">
                    <span>Ciclo</span>
                    <span>Objetivo</span>
                    <span>Estructura</span>
                    <span>Acciones</span>
                  </div>
                )}
                <ul className={`wl__list wl__list--${view}`} aria-label="Ciclos">
                  {visible.map(renderItem)}
                </ul>
                {!showAll && filtered.length > PAGE_SIZE && (
                  <button type="button" className="wl__btn wl__more" onClick={() => setShowAll(true)}>
                    Ver todos ({filtered.length - PAGE_SIZE} más)
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
