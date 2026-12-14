import { useState, useEffect, useMemo } from 'react';
import { storage } from '../services/storage';
import { toast } from '../utils/toast';
import { useAuth } from '../contexts/AuthProvider';
import WorkoutBuilderView from './WorkoutBuilderView';
import WorkoutAssignmentModal from './WorkoutAssignmentModal';
import WorkoutPreviewModal from './WorkoutPreviewModal';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Tags, Plus, Search, LayoutGrid, Rows3, PanelLeftOpen, Send, Pencil, Copy, FileDown, Trash2, User } from 'lucide-react';
import WorkoutFolders from './WorkoutFolders';
import { workoutTagChips } from '../utils/workoutTags';
import { useStoredState } from '../hooks/useStoredState';
import { formatDate } from '../utils/dateUtils';
import PageHeader from './ui/PageHeader';
import TrainingTabs from './TrainingTabs';
import { catalogPath } from '../utils/catalogLinks';
import './WorkoutManager.css';
import './WorkoutList.css';
import { loadGroupCatalog, getTagIds, workoutTaggedWith, groupDisplayName } from '../utils/clientGroups';
import FilterSelect from './ui/FilterSelect';
import { SessionKindTag } from './ui/SessionKind';
import { SESSION_KINDS, sessionKind } from '../utils/blockTypes';

// Filtro por tipo de sesión (calculado según sus bloques)
const KIND_OPTIONS = Object.values(SESSION_KINDS).map(k => ({ value: k.id, label: k.label }));

function stripAccents(str) {
  if (!str) return '';
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export default function WorkoutManager() {
  const { userProfile } = useAuth();
  const [workouts, setWorkouts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingWorkout, setEditingWorkout] = useState(null);

  // Filtros
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState(null);
  const [sortOrder, setSortOrder] = useState('recent'); // 'recent' | 'name' | 'updated'

  // Listas compactas: por defecto solo se ven los primeros N, con opción
  // de desplegar el resto (la búsqueda ya permite llegar a cualquiera).
  const WORKOUTS_PAGE_SIZE = 24;
  const [showAllWorkouts, setShowAllWorkouts] = useState(false);

  // Selección múltiple: para poder asignar o borrar varios entrenamientos
  // de una sola vez en vez de fila por fila.
  const [selectedIds, setSelectedIds] = useState([]);

  // Modales
  const [assignWorkoutIds, setAssignWorkoutIds] = useState(null); // array de ids a asignar
  const navigate = useNavigate();
  // Al hacer clic en un entrenamiento se abre esta vista previa en vez del
  // constructor directamente; "Editar" dentro de ella es lo que abre el
  // constructor de verdad.
  const [previewWorkout, setPreviewWorkout] = useState(null);

  // Vista (tarjetas o filas), grupos abiertos y panel plegado: se recuerdan
  // en este navegador.
  const [view, setView] = useStoredState('julit.sesiones.vista', 'grid');
  const [openFolders, setOpenFolders] = useStoredState('julit.sesiones.gruposAbiertos', {});
  const [foldersCollapsed, setFoldersCollapsed] = useStoredState('julit.sesiones.panelPlegado', false);

  // Grupos, subgrupos y clientes: para las carpetas y las etiquetas
  const [groups, setGroups] = useState([]);
  const [subgroups, setSubgroups] = useState([]);
  const [clients, setClients] = useState([]);
  const [folder, setFolder] = useState('all'); // 'all' | 'none' | 'g:<id>' | 'c:<id>'

  // Cargar datos
  const [errorMsg, setErrorMsg] = useState(null);

  async function loadData() {
    try {
      // Sin setLoading(true): "loading" empieza en true y solo la primera carga
      // muestra el aviso. Las recargas (al guardar, al tocar grupos...) no
      // sustituyen la página, así no se cierra ni reinicia ninguna ventana abierta.
      setErrorMsg(null);
      const [dbWorkouts, groupCatalog, dbClients] = await Promise.all([
        storage.getWorkouts(),
        loadGroupCatalog(),
        storage.getClients()
      ]);
      setWorkouts(dbWorkouts);
      setGroups(groupCatalog.groups);
      setSubgroups(groupCatalog.subgroups);
      setClients(dbClients);
    } catch (error) {
      console.error("Error loading workout data:", error);
      setErrorMsg(error.message || String(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  // --- CRUD Rutinas ---
  const handleOpenCreate = () => {
    setEditingWorkout(null);
    setShowBuilder(true);
  };

  // "Crear sesión" desde otra pantalla (Hoy): /coach/workouts/sessions?nueva=1
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('nueva') !== '1') return;
    setSearchParams({}, { replace: true });
    handleOpenCreate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleOpenEdit = (w) => {
    setPreviewWorkout(null);
    setEditingWorkout(w);
    setShowBuilder(true);
  };

  const handleDuplicateWorkout = async (w) => {
    try {
      const cloned = await storage.duplicateWorkout(w.id);
      setWorkouts(prev => [cloned, ...prev]);
      setPreviewWorkout(null);
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Se actualiza el estado local en vez de volver a llamar a loadData():
  // loadData() pone loading=true, y con eso toda la sección se sustituye un
  // instante por "Cargando módulo de entrenamientos...", un parpadeo que se
  // siente como si la página entera se hubiera recargado solo por borrar
  // una fila.
  const handleDeleteWorkout = async (id, name) => {
    if (!window.confirm(`¿Seguro que deseas eliminar la plantilla "${name}"? Se borrarán también todas sus asignaciones programadas.`)) return;
    await storage.deleteWorkout(id);
    toast.success('Entrenamiento eliminado');
    setWorkouts(prev => prev.filter(w => w.id !== id));
    setSelectedIds(prev => prev.filter(sid => sid !== id));
  };

  const handleBulkDeleteWorkouts = async () => {
    const count = selectedIds.length;
    if (count === 0) return;
    if (!window.confirm(`¿Seguro que deseas eliminar ${count} entrenamiento${count === 1 ? '' : 's'}? Se borrarán también todas sus asignaciones programadas.`)) return;
    await Promise.all(selectedIds.map(id => storage.deleteWorkout(id)));
    const idsSet = new Set(selectedIds);
    setWorkouts(prev => prev.filter(w => !idsSet.has(w.id)));
    setSelectedIds([]);
  };

  const toggleSelected = (id) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(sid => sid !== id) : [...prev, id]);
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = visibleWorkouts.map(w => w.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : visibleIds);
  };

  // Plantilla suelta, sin asignar a nadie todavía: deportista y fecha se
  // dejan en blanco en el PDF en vez de exigir una asignación primero.
  const handleDownloadTemplatePdf = async (workout) => {
    try {
      // Carga diferida: jsPDF (con sus tablas de fuentes) solo se descarga
      // cuando alguien pulsa "PDF", no en cada carga de esta página.
      const { downloadWorkoutTemplatePdf } = await import('../utils/workoutPdf');
      await downloadWorkoutTemplatePdf(workout, { coachName: userProfile?.fullName });
    } catch (err) {
      toast.error(err.message);
    }
  };

  // --- Carpetas y etiquetas ---
  const clientFullName = (id) => {
    const c = clients.find(cl => String(cl.id) === String(id));
    return c ? `${c.firstName} ${c.lastName}` : null;
  };

  const isUntagged = (w) => {
    const t = getTagIds(w);
    return t.groupIds.length === 0 && t.subgroupIds.length === 0 && t.clientIds.length === 0;
  };

  // Entrar en un grupo muestra también lo etiquetado con sus subgrupos.
  const workoutInFolder = (w, key) => {
    if (key === 'none') return isUntagged(w);
    if (key.startsWith('g:')) return workoutTaggedWith(w, key.slice(2), subgroups);
    if (key.startsWith('c:')) return getTagIds(w).clientIds.includes(key.slice(2));
    return true;
  };

  // Secciones del panel de grupos: Todos · un desplegable por grupo (con sus
  // subgrupos) · subgrupos sueltos · Clientes (desplegable) · Sin etiquetar.
  const folderSections = useMemo(() => {
    const countFor = (id) => workouts.filter(w => workoutTaggedWith(w, id, subgroups)).length;
    const secs = [{ key: 'all', label: 'Todos', count: workouts.length }];
    // Un grupo sin subgrupos es una opción normal, sin desplegable vacío.
    const groupSection = (g) => {
      const children = subgroups
        .filter(sg => String(sg.categoryId) === String(g.id))
        .map(sg => ({ key: `g:${sg.id}`, label: sg.name, count: countFor(sg.id) }));
      return children.length > 0
        ? { id: `g-${g.id}`, key: `g:${g.id}`, label: g.name, count: countFor(g.id), children }
        : { key: `g:${g.id}`, label: g.name, count: countFor(g.id) };
    };

    // Solo los clientes que tienen algún entrenamiento etiquetado
    const nameOf = (id) => {
      const c = clients.find(cl => String(cl.id) === String(id));
      return c ? `${c.firstName} ${c.lastName}` : null;
    };
    const taggedClientIds = [...new Set(workouts.flatMap(w => getTagIds(w).clientIds))]
      .filter(id => nameOf(id))
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'));
    const clientItems = taggedClientIds.map(id => ({
      key: `c:${id}`,
      label: nameOf(id),
      count: workouts.filter(w => getTagIds(w).clientIds.includes(id)).length
    }));

    // Si existe un grupo que se llama "Clientes", el desplegable de
    // deportistas se funde con él para que no salgan dos "Clientes".
    const isClientesName = (n) => stripAccents(String(n || '').trim()) === 'clientes';
    const clientesGroup = groups.find(g => isClientesName(g.name));

    groups.forEach(g => {
      if (g === clientesGroup) return;
      secs.push(groupSection(g));
    });
    const groupIdSet = new Set(groups.map(g => String(g.id)));
    subgroups
      .filter(sg => !groupIdSet.has(String(sg.categoryId)))
      .forEach(sg => secs.push({ key: `g:${sg.id}`, label: sg.name, count: countFor(sg.id) }));

    if (clientesGroup) {
      const base = groupSection(clientesGroup);
      const children = [...(base.children || []), ...clientItems];
      secs.push(children.length > 0
        ? { ...base, id: `g-${clientesGroup.id}`, children }
        : base);
    } else if (clientItems.length > 0) {
      secs.push({ id: 'clients', label: 'Clientes', children: clientItems });
    }
    secs.push({
      key: 'none',
      label: 'Sin etiquetar',
      count: workouts.filter(w => {
        const t = getTagIds(w);
        return t.groupIds.length === 0 && t.subgroupIds.length === 0 && t.clientIds.length === 0;
      }).length
    });
    return secs;
  }, [workouts, groups, subgroups, clients]);

  const folderLabel = (() => {
    if (folder === 'all') return 'Todas las sesiones';
    if (folder === 'none') return 'Sin etiquetar';
    if (folder.startsWith('c:')) return clientFullName(folder.slice(2)) || 'Cliente';
    return groupDisplayName(folder.slice(2), groups, subgroups) || 'Grupo';
  })();

  // --- Filtrado ---
  const filteredWorkouts = useMemo(() => {
    let result = workouts;

    // Carpeta elegida (grupo, subgrupo, cliente o sin etiquetar)
    if (folder !== 'all') {
      result = result.filter(w => workoutInFolder(w, folder));
    }

    if (kindFilter) {
      result = result.filter(w => sessionKind(w.blocks, w.kindOverride) === kindFilter);
    }

    if (search.trim()) {
      const query = stripAccents(search);
      result = result.filter(w => {
        const nameMatch = stripAccents(w.name).includes(query);
        const descMatch = stripAccents(w.description).includes(query);
        return nameMatch || descMatch;
      });
    }

    const sorted = [...result];
    if (sortOrder === 'name') {
      sorted.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));
    } else {
      const field = sortOrder === 'updated' ? 'updatedAt' : 'createdAt';
      sorted.sort((a, b) => new Date(b[field] || 0) - new Date(a[field] || 0));
    }
    return sorted;
  }, [workouts, search, sortOrder, folder, subgroups, kindFilter]);

  const visibleWorkouts = showAllWorkouts ? filteredWorkouts : filteredWorkouts.slice(0, WORKOUTS_PAGE_SIZE);

  if (showBuilder) {
    return (
      <WorkoutBuilderView
        editingWorkout={editingWorkout}
        onClose={() => {
          setShowBuilder(false);
          setEditingWorkout(null);
        }}
        onSave={loadData}
      />
    );
  }

  const allVisibleSelected = visibleWorkouts.length > 0 && visibleWorkouts.every(w => selectedIds.includes(w.id));

  const renderItem = (w) => {
    const chips = workoutTagChips(w, groups, subgroups, clients);
    const selected = selectedIds.includes(w.id);
    return (
      <li
        key={w.id}
        className={`wl__item ${selected ? 'wl__item--selected' : ''}`}
        onClick={() => setPreviewWorkout(w)}
      >
        <div className="wl__cell wl__cell--main">
          <input
            type="checkbox"
            className="wl__check"
            checked={selected}
            onChange={() => toggleSelected(w.id)}
            onClick={e => e.stopPropagation()}
            aria-label={`Seleccionar ${w.name}`}
          />
          <div className="wl__main-text">
            {/* La tarjeta entera responde al ratón; con teclado se usa este
                botón (Tab + Enter). */}
            <div className="wl__name-row">
              <button
                type="button"
                className="wl__name"
                onClick={e => { e.stopPropagation(); setPreviewWorkout(w); }}
              >
                {w.name}
              </button>
              <SessionKindTag kind={sessionKind(w.blocks, w.kindOverride)} />
            </div>
            {/* En tarjetas la línea de etiquetas siempre ocupa su sitio, para que
                descripción, fecha y acciones queden a la misma altura en todas. */}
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
        <p className={`wl__cell wl__desc ${w.description ? '' : 'wl__desc--empty'}`}>
          {w.description || 'Sin descripción'}
        </p>
        <p className="wl__cell wl__date">
          <span className="wl__date-label">Creada el </span>
          <time dateTime={w.createdAt || undefined}>{w.createdAt ? formatDate(w.createdAt) : '—'}</time>
        </p>
        <div className="wl__cell wl__actions" onClick={e => e.stopPropagation()}>
          <button type="button" className="wl__btn wl__btn--primary" onClick={() => setAssignWorkoutIds([w.id])}>
            <Send size={14} strokeWidth={2} aria-hidden="true" />
            Asignar
          </button>
          <button type="button" className="wl__btn" onClick={() => handleOpenEdit(w)} title="Abrir en el constructor">
            <Pencil size={14} strokeWidth={2} aria-hidden="true" />
            Editar
          </button>
          <button type="button" className="wl__btn" onClick={() => handleDuplicateWorkout(w)} title="Crear una copia de esta sesión">
            <Copy size={14} strokeWidth={2} aria-hidden="true" />
            Duplicar
          </button>
          <div className="wl__extra">
            <button type="button" className="wl__btn wl__btn--icon" onClick={() => handleDownloadTemplatePdf(w)} title="Descargar PDF" aria-label={`Descargar PDF de ${w.name}`}>
              <FileDown size={15} strokeWidth={2} aria-hidden="true" />
            </button>
            <button type="button" className="wl__btn wl__btn--icon wl__btn--danger" onClick={() => handleDeleteWorkout(w.id, w.name)} title="Eliminar definitivamente" aria-label={`Eliminar ${w.name}`}>
              <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </li>
    );
  };

  return (
    <section className="cm wl-page" aria-label="Entrenamientos: sesiones">
      <PageHeader
        title="Entrenamientos"
        subtitle="Sesiones: crea entrenamientos estructurados y asígnalos rápido a clientes o equipos."
        actions={
          <>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={() => navigate(catalogPath('grupos'))} title="Gestionar grupos y subgrupos en Ajustes → Catálogos">
              <Tags size={16} strokeWidth={2} aria-hidden="true" />
              Grupos
            </button>
            <button type="button" className="ph__btn" onClick={handleOpenCreate}>
              <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
              Crear sesión
            </button>
          </>
        }
      >
        <TrainingTabs />
        <div className="ph__search">
          <Search size={16} strokeWidth={2} aria-hidden="true" />
          <input
            type="search"
            placeholder="Buscar sesión por nombre o descripción…"
            value={search}
            onChange={e => { setSearch(e.target.value); setShowAllWorkouts(false); }}
            aria-label="Buscar sesiones"
          />
        </div>
      </PageHeader>

      {loading ? (
        <p className="wl__state" role="status">Cargando sesiones…</p>
      ) : errorMsg ? (
        <div className="wl__state wl__state--error" role="alert">
          <p>No se pudieron cargar las sesiones: {errorMsg}</p>
          <button type="button" className="wl__btn" onClick={loadData}>Reintentar</button>
        </div>
      ) : (
        <div className={`wl__layout ${foldersCollapsed ? 'wl__layout--collapsed' : ''}`}>
          {!foldersCollapsed && (
            <WorkoutFolders
              sections={folderSections}
              folder={folder}
              onSelect={(key) => { setFolder(key); setShowAllWorkouts(false); }}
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
                <strong>{folderLabel}</strong> · {filteredWorkouts.length} sesi{filteredWorkouts.length === 1 ? 'ón' : 'ones'}
              </p>

              {selectedIds.length > 0 && (
                <div className="wl__bulk">
                  <span>{selectedIds.length} seleccionada{selectedIds.length === 1 ? '' : 's'}</span>
                  <button type="button" className="wl__btn wl__btn--primary" onClick={() => setAssignWorkoutIds(selectedIds)}>
                    Asignar seleccionadas
                  </button>
                  <button type="button" className="wl__btn wl__btn--danger" onClick={handleBulkDeleteWorkouts}>
                    Eliminar seleccionadas
                  </button>
                </div>
              )}

              <div className="wl__tools">
                <label className="wl__select-all">
                  <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible} />
                  Seleccionar todas
                </label>
                <FilterSelect
                  size="sm"
                  className="wl__kind-filter"
                  placeholder="Tipo"
                  ariaLabel="Filtrar por tipo de sesión"
                  value={kindFilter}
                  options={KIND_OPTIONS}
                  onChange={v => { setKindFilter(v || null); setShowAllWorkouts(false); }}
                />
                <select
                  className="wl__sort"
                  value={sortOrder}
                  onChange={e => setSortOrder(e.target.value)}
                  aria-label="Ordenar sesiones"
                >
                  <option value="recent">Más recientes</option>
                  <option value="name">Alfabético (A-Z)</option>
                  <option value="updated">Últimas modificadas</option>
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

            {filteredWorkouts.length === 0 ? (
              <div className="wl__empty">
                <p>{workouts.length === 0 ? 'Todavía no hay sesiones.' : 'No hay sesiones con este filtro.'}</p>
                <span>{workouts.length === 0 ? 'Crea la primera con "Crear sesión".' : 'Prueba con otro grupo o cambia la búsqueda.'}</span>
              </div>
            ) : (
              <>
                {view === 'rows' && (
                  <div className="wl__rows-head" aria-hidden="true">
                    <span>Sesión</span>
                    <span>Descripción</span>
                    <span>Creada</span>
                    <span>Acciones</span>
                  </div>
                )}
                <ul className={`wl__list wl__list--${view}`} aria-label="Sesiones">
                  {visibleWorkouts.map(renderItem)}
                </ul>

                {!showAllWorkouts && filteredWorkouts.length > WORKOUTS_PAGE_SIZE && (
                  <button type="button" className="wl__btn wl__more" onClick={() => setShowAllWorkouts(true)}>
                    Ver todas ({filteredWorkouts.length - WORKOUTS_PAGE_SIZE} más)
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* MODALES */}
      {assignWorkoutIds && (
        <WorkoutAssignmentModal
          workoutIds={assignWorkoutIds}
          onClose={() => setAssignWorkoutIds(null)}
          onSave={() => {
            setAssignWorkoutIds(null);
            setSelectedIds([]);
            loadData();
          }}
        />
      )}

      {previewWorkout && (
        <WorkoutPreviewModal
          workout={previewWorkout}
          onClose={() => setPreviewWorkout(null)}
          onEdit={() => handleOpenEdit(previewWorkout)}
          onDuplicate={() => handleDuplicateWorkout(previewWorkout)}
          onAssign={() => {
            setAssignWorkoutIds([previewWorkout.id]);
            setPreviewWorkout(null);
          }}
        />
      )}
    </section>
  );
}
