import { useState, useEffect, useMemo, useRef } from 'react';
import { storage } from '../services/storage';
import { toast } from '../utils/toast';
import { useAuth } from '../contexts/AuthProvider';
import WorkoutBuilderView from './WorkoutBuilderView';
import WorkoutAssignmentModal from './WorkoutAssignmentModal';
import WorkoutPreviewModal from './WorkoutPreviewModal';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Tags, Plus, Search, LayoutGrid, Rows3, X, Send, Pencil, Copy, FileDown, Trash2, User } from 'lucide-react';
import GroupChips from './ui/GroupChips';
import SessionTable from './SessionTable';
import { workoutTagChips } from '../utils/workoutTags';
import { useStoredState } from '../hooks/useStoredState';
import { useViewState } from '../hooks/useViewState';
import { useBuilderRoute } from '../hooks/useBuilderRoute';
import { useRowSelection } from '../hooks/useRowSelection';
import { formatDate } from '../utils/dateUtils';
import PageHeader from './ui/PageHeader';
import TrainingTabs from './TrainingTabs';
import { catalogPath } from '../utils/catalogLinks';
import './WorkoutManager.css';
import './WorkoutList.css';
import { loadGroupCatalog, getTagIds, workoutTaggedWith } from '../utils/clientGroups';
import FilterSelect from './ui/FilterSelect';
import { buildFolderSections } from '../utils/folderSections';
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
  const { builder, openNew, openEdit, close: closeBuilder } = useBuilderRoute('/coach/workouts/sessions', storage.getWorkoutById, 'Esa sesión ya no existe.');

  // Filtros
  const [search, setSearch] = useViewState('sesiones.busqueda', '');
  const [kindFilter, setKindFilter] = useViewState('sesiones.tipo', null);
  const [sortOrder, setSortOrder] = useViewState('sesiones.orden', 'recent'); // 'recent' | 'name' | 'updated'

  // Listas compactas: por defecto solo se ven los primeros N, con opción
  // de desplegar el resto (la búsqueda ya permite llegar a cualquiera).
  const WORKOUTS_PAGE_SIZE = 24;
  const [showAllWorkouts, setShowAllWorkouts] = useViewState('sesiones.todas', false);

  // Selección múltiple: para poder asignar o borrar varios entrenamientos
  // de una sola vez en vez de fila por fila.
  const { selectedIds, setSelectedIds, bind } = useRowSelection();

  // Modales
  const [assignWorkoutIds, setAssignWorkoutIds] = useState(null); // array de ids a asignar
  const navigate = useNavigate();
  // Al hacer clic en un entrenamiento se abre esta vista previa en vez del
  // constructor directamente; "Editar" dentro de ella es lo que abre el
  // constructor de verdad.
  const [previewWorkout, setPreviewWorkout] = useState(null);

  // Vista (lista o tarjetas): se recuerda en este navegador. Clave nueva: desde
  // la fase 16-17 la vista de entrada es la lista.
  const [view, setView] = useStoredState('julit.sesiones.vistaLista', 'rows');

  // Grupos, subgrupos y clientes: para las carpetas y las etiquetas
  const [groups, setGroups] = useState([]);
  const [subgroups, setSubgroups] = useState([]);
  const [clients, setClients] = useState([]);
  const [folder, setFolder] = useViewState('sesiones.grupo', 'all'); // 'all' | 'none' | 'g:<id>' | 'c:<id>'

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
  // Enlaces antiguos a "Crear sesión": /coach/workouts/sessions?nueva=1
  const [searchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get('nueva') !== '1') return;
    navigate('/coach/workouts/sessions/new', { replace: true });
  }, [searchParams, navigate]);

  const handleOpenEdit = (w) => {
    setPreviewWorkout(null);
    openEdit(w.id);
  };

  // Copias recién hechas: salen arriba, juntas y en el orden de los originales,
  // hasta que se cambia un filtro o el orden (`key`).
  const [fresh, setFresh] = useState({ key: '', ids: [] });
  const listKey = JSON.stringify([folder, kindFilter, search.trim(), sortOrder]);
  const [duplicating, setDuplicating] = useState(false);
  const duplicatingRef = useRef(false); // frena el segundo clic aunque aún no se haya repintado

  const duplicateWorkouts = async (list) => {
    if (duplicatingRef.current || list.length === 0) return { copies: [], failed: [] };
    duplicatingRef.current = true;
    setDuplicating(true);
    const copies = [];
    const failed = [];
    // De la última a la primera: así la primera es la más reciente y el orden
    // se mantiene también al volver a entrar.
    for (const w of [...list].reverse()) {
      try {
        copies.unshift(await storage.duplicateWorkout(w.id));
      } catch (err) {
        console.error(err);
        failed.unshift(w.name);
      }
    }
    if (copies.length > 0) {
      setWorkouts(prev => [...copies, ...prev]);
      setFresh(prev => ({ key: listKey, ids: [...copies.map(c => c.id), ...(prev.key === listKey ? prev.ids : [])] }));
      toast.success(copies.length === 1 ? '1 sesión duplicada' : `${copies.length} sesiones duplicadas`);
    }
    if (failed.length > 0) toast.error(`No se ${failed.length === 1 ? 'pudo' : 'pudieron'} duplicar: ${failed.join(', ')}`);
    duplicatingRef.current = false;
    setDuplicating(false);
    return { copies, failed };
  };

  const handleDuplicateWorkout = async (w) => {
    const { copies } = await duplicateWorkouts([w]);
    if (copies.length > 0) setPreviewWorkout(null);
  };

  const handleBulkDuplicate = async () => {
    // En el orden de la lista; las marcadas que el filtro esconde, al final.
    const order = [...filteredWorkouts, ...workouts.filter(w => !filteredWorkouts.includes(w))];
    const { copies } = await duplicateWorkouts(order.filter(w => selectedIds.includes(w.id)));
    if (copies.length > 0) setSelectedIds(copies.map(c => c.id));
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

  // Chips de grupo (ver utils/folderSections.js)
  const folderSections = useMemo(
    () => buildFolderSections(workouts, groups, subgroups, clients),
    [workouts, groups, subgroups, clients]
  );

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
    const ids = fresh.key === listKey ? fresh.ids : [];
    if (ids.length === 0) return sorted;
    const byId = new Map(workouts.map(w => [w.id, w]));
    return [...ids.map(id => byId.get(id)).filter(Boolean), ...sorted.filter(w => !ids.includes(w.id))];
  }, [workouts, search, sortOrder, folder, subgroups, kindFilter, fresh, listKey]);

  // Si se duplican muchas, se ven todas las copias.
  const pageSize = Math.max(WORKOUTS_PAGE_SIZE, fresh.key === listKey ? fresh.ids.length : 0);
  const visibleWorkouts = showAllWorkouts ? filteredWorkouts : filteredWorkouts.slice(0, pageSize);

  if (builder?.loading) return <p className="wl__state" role="status">Abriendo la sesión…</p>;
  if (builder) {
    return (
      <WorkoutBuilderView
        key={builder.key}
        editingWorkout={builder.item}
        onClose={closeBuilder}
        onSave={loadData}
      />
    );
  }

  const allVisibleSelected = visibleWorkouts.length > 0 && visibleWorkouts.every(w => selectedIds.includes(w.id));
  const { rowProps, checkProps } = bind(visibleWorkouts);

  const renderItem = (w) => {
    const chips = workoutTagChips(w, groups, subgroups, clients);
    const selected = selectedIds.includes(w.id);
    return (
      <li
        key={w.id}
        className={`wl__item ${selected ? 'wl__item--selected' : ''}`}
        {...rowProps(w.id)}
      >
        <div className="wl__cell wl__cell--main">
          <input
            type="checkbox"
            className="wl__check"
            {...checkProps(w.id)}
            aria-label={`Seleccionar ${w.name}`}
          />
          <div className="wl__main-text">
            {/* Solo el nombre abre la vista previa; el resto marca la tarjeta. */}
            <div className="wl__name-row">
              <button
                type="button"
                className="wl__name"
                onClick={() => setPreviewWorkout(w)}
              >
                {w.name}
              </button>
              <SessionKindTag kind={sessionKind(w.blocks, w.kindOverride)} />
            </div>
            {/* En tarjetas la línea de etiquetas siempre ocupa su sitio, para que
                descripción, fecha y acciones queden a la misma altura en todas. */}
            {chips.length === 0 && <div className="wl__chips" aria-hidden="true" />}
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
        <p className="wl__cell wl__desc">{w.description}</p>
        <p className="wl__cell wl__date">
          <span className="wl__date-label">Creada el </span>
          <time dateTime={w.createdAt || undefined}>{w.createdAt ? formatDate(w.createdAt) : '—'}</time>
        </p>
        <div className="wl__cell wl__actions">
          <button type="button" className="wl__btn wl__btn--primary" onClick={() => setAssignWorkoutIds([w.id])}>
            <Send size={14} strokeWidth={2} aria-hidden="true" />
            Asignar
          </button>
          <button type="button" className="wl__btn" onClick={() => handleOpenEdit(w)} title="Abrir en el constructor">
            <Pencil size={14} strokeWidth={2} aria-hidden="true" />
            Editar
          </button>
          <button type="button" className="wl__btn" onClick={() => handleDuplicateWorkout(w)} disabled={duplicating} title="Crear una copia de esta sesión">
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
        actions={
          <>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={() => navigate(catalogPath('grupos'))} title="Gestionar grupos y subgrupos en Ajustes → Catálogos">
              <Tags size={16} strokeWidth={2} aria-hidden="true" />
              <span className="ph__btn-label">Grupos</span>
            </button>
            <button type="button" className="ph__btn" onClick={openNew}>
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
        <div className="wl__main">
            <div className="wl__chipbar">
              <GroupChips sections={folderSections} value={folder} onChange={(key) => { setFolder(key); setShowAllWorkouts(false); }} />
              <p className="sr-only" aria-live="polite">{filteredWorkouts.length} sesi{filteredWorkouts.length === 1 ? 'ón' : 'ones'}</p>

              {selectedIds.length > 0 ? (
                <div className="wl__bulk">
                  <span>{selectedIds.length} seleccionada{selectedIds.length === 1 ? '' : 's'}</span>
                  <button type="button" className="wl__btn wl__btn--primary" onClick={() => setAssignWorkoutIds(selectedIds)}>Asignar</button>
                  <button type="button" className="wl__btn" onClick={handleBulkDuplicate} disabled={duplicating}>{duplicating ? 'Duplicando…' : 'Duplicar'}</button>
                  <button type="button" className="wl__btn wl__btn--danger" onClick={handleBulkDeleteWorkouts} disabled={duplicating}>Borrar</button>
                  <button type="button" className="wl__btn wl__btn--icon" onClick={() => setSelectedIds([])} title="Quitar la selección" aria-label="Quitar la selección"><X size={15} strokeWidth={2} aria-hidden="true" /></button>
                </div>
              ) : (
              <div className="wl__tools">
                {view === 'grid' && (
                  <label className="wl__select-all">
                    <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible} />
                    Todas
                  </label>
                )}
                <FilterSelect
                  size="sm"
                  shield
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
                  <option value="recent">Recientes</option>
                  <option value="name">A-Z</option>
                  <option value="updated">Modificadas</option>
                </select>
                {/* Un solo botón: enseña la vista a la que se pasa. */}
                <button type="button" className="wl__viewbtn" onClick={() => setView(view === 'grid' ? 'rows' : 'grid')}
                  title={view === 'grid' ? 'Ver en lista' : 'Ver en tarjetas'} aria-label={view === 'grid' ? 'Ver en lista' : 'Ver en tarjetas'}>
                  {view === 'grid' ? <Rows3 size={16} strokeWidth={2} aria-hidden="true" /> : <LayoutGrid size={16} strokeWidth={2} aria-hidden="true" />}
                </button>
              </div>
              )}
            </div>

            {filteredWorkouts.length === 0 ? (
              <div className="wl__empty">
                <p>{workouts.length === 0 ? 'Todavía no hay sesiones.' : 'No hay sesiones con este filtro.'}</p>
                <span>{workouts.length === 0 ? 'Crea la primera con "Crear sesión".' : 'Prueba con otro grupo o cambia la búsqueda.'}</span>
              </div>
            ) : (
              <>
                {view === 'rows' ? (
                  <SessionTable
                    workouts={visibleWorkouts}
                    chipsOf={w => workoutTagChips(w, groups, subgroups, clients)}
                    selectedIds={selectedIds}
                    rowProps={rowProps}
                    checkProps={checkProps}
                    onToggleAll={toggleSelectAllVisible}
                    onOpen={setPreviewWorkout}
                    onAssign={w => setAssignWorkoutIds([w.id])}
                    onEdit={handleOpenEdit}
                    onDuplicate={handleDuplicateWorkout}
                    duplicating={duplicating}
                    onPdf={handleDownloadTemplatePdf}
                    onDelete={w => handleDeleteWorkout(w.id, w.name)}
                  />
                ) : (
                  <ul className="wl__list wl__list--grid" aria-label="Sesiones">
                    {visibleWorkouts.map(renderItem)}
                  </ul>
                )}

                {!showAllWorkouts && filteredWorkouts.length > pageSize && (
                  <button type="button" className="wl__btn wl__more" onClick={() => setShowAllWorkouts(true)}>
                    Ver todas ({filteredWorkouts.length - pageSize} más)
                  </button>
                )}
              </>
            )}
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
