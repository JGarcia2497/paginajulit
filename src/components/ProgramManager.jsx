import { useState, useEffect, useMemo } from 'react';
import { storage } from '../services/storage';
import { toast } from '../utils/toast';
import { formatDayKey } from '../utils/dateUtils';
import ProgramBuilderView from './ProgramBuilderView';
import ProgramAssignmentModal from './ProgramAssignmentModal';
import ProgramPreviewModal from './ProgramPreviewModal';
import ProgramCancelModal from './ProgramCancelModal';
import WorkoutFolders from './WorkoutFolders';
import { useNavigate } from 'react-router-dom';
import { Tags, Plus, Search, LayoutGrid, Rows3, PanelLeftOpen, Pencil, Copy, Trash2, Send, User, Users, Ban } from 'lucide-react';
import PageHeader from './ui/PageHeader';
import TrainingTabs from './TrainingTabs';
import { catalogPath } from '../utils/catalogLinks';
import { workoutTagChips } from '../utils/workoutTags';
import { useStoredState } from '../hooks/useStoredState';
import { buildFolderSections } from '../utils/folderSections';
import { loadGroupCatalog, groupDisplayName, getTagIds, workoutTaggedWith } from '../utils/clientGroups';
import { mondayOf } from '../utils/programSessions';
import './ProgramManager.css';
import './WorkoutManager.css';
import './WorkoutList.css';

function stripAccents(str) {
  if (!str) return '';
  return str.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const PAGE_SIZE = 24;
const fullName = (c) => `${c?.firstName || ''} ${c?.lastName || ''}`.trim();
const sessionsOf = (p) => (p.weeks || []).reduce((n, w) => n + (w.days || []).filter(d => !d.restDay && d.workoutId).length, 0);

/* Último día de un programa asignado: el domingo de su última semana. */
function endKey(startDate, weeks) {
  const monday = mondayOf(startDate);
  if (!monday) return null;
  const [y, m, d] = monday.split('-').map(Number);
  const end = new Date(y, m - 1, d + Number(weeks || 1) * 7 - 1);
  return `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
}

/* Entrenamientos › Programas: misma lista que la de sesiones y ciclos
   (tarjetas o filas, panel de grupos y etiquetas suaves). Al pulsar un
   programa se abre su vista previa. */
export default function ProgramManager() {
  const navigate = useNavigate();
  const [programs, setPrograms] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [teams, setTeams] = useState([]); // programas asignados a un equipo
  const [clients, setClients] = useState([]);
  const [groups, setGroups] = useState([]);
  const [subgroups, setSubgroups] = useState([]);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingProgram, setEditingProgram] = useState(null);
  const [previewProgram, setPreviewProgram] = useState(null);

  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState('recent');
  const [showAll, setShowAll] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [folder, setFolder] = useState('all');
  const [view, setView] = useStoredState('julit.programas.vista', 'grid');
  const [openFolders, setOpenFolders] = useStoredState('julit.programas.gruposAbiertos', {});
  const [foldersCollapsed, setFoldersCollapsed] = useStoredState('julit.programas.panelPlegado', false);

  const [assignProgramIds, setAssignProgramIds] = useState(null);
  const [cancelling, setCancelling] = useState(null); // { programName, assignments }

  async function loadData() {
    try {
      setErrorMsg(null);
      const [dbPrograms, dbAssigns, dbClients, groupCatalog, dbTeams] = await Promise.all([
        storage.getPrograms(),
        storage.getProgramAssignments(),
        storage.getClients(),
        loadGroupCatalog(),
        storage.getTeamAssignments().catch(err => { console.error(err); return []; })
      ]);
      setTeams(dbTeams.filter(t => t.kind === 'program' && t.status === 'active'));
      setPrograms(dbPrograms);
      setAssignments(dbAssigns);
      setClients(dbClients);
      setGroups(groupCatalog.groups);
      setSubgroups(groupCatalog.subgroups);
    } catch (error) {
      console.error('Error cargando los programas:', error);
      setErrorMsg(error.message || String(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadData(); }, []);

  const activeOf = (programId) => assignments.filter(a => String(a.programId) === String(programId) && a.status === 'active');

  const teamsOf = (programId) => teams.filter(t => String(t.programId) === String(programId));
  const teamName = (t) => groupDisplayName(t.groupId, groups, subgroups) || 'Equipo';
  // Los que lo tienen por su equipo cuentan con el equipo, no uno a uno.
  const looseOf = (programId) => activeOf(programId).filter(a => !teams.some(t => t.id === a.teamAssignmentId));

  const handleOpenCreate = () => { setEditingProgram(null); setShowBuilder(true); };
  const handleOpenEdit = async (p) => {
    const full = await storage.getProgramById(p.id);
    setPreviewProgram(null);
    setEditingProgram(full);
    setShowBuilder(true);
  };

  const handleDuplicate = async (p) => {
    try {
      await storage.duplicateProgram(p.id);
      toast.success('Programa duplicado');
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (p) => {
    if (!window.confirm(`¿Eliminar el programa "${p.name}"? No se puede eliminar si está asignado a algún cliente: cancela antes sus asignaciones.`)) return;
    try {
      await storage.deleteProgram(p.id);
      toast.success('Programa eliminado');
      setPrograms(prev => prev.filter(x => x.id !== p.id));
      setSelectedIds(prev => prev.filter(id => id !== p.id));
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleBulkDelete = async () => {
    const count = selectedIds.length;
    if (count === 0) return;
    if (!window.confirm(`¿Eliminar ${count} programa${count === 1 ? '' : 's'}? Los que estén asignados no se podrán eliminar.`)) return;
    const done = [];
    for (const id of selectedIds) {
      try { await storage.deleteProgram(id); done.push(id); } catch (err) { toast.error(err.message); }
    }
    setPrograms(prev => prev.filter(p => !done.includes(p.id)));
    setSelectedIds([]);
  };

  const toggleSelected = (id) => setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  const askCancel = (programId, list = null, teamList = null) => {
    const prog = programs.find(p => String(p.id) === String(programId));
    const target = list || looseOf(programId);
    const targetTeams = teamList || (list ? [] : teamsOf(programId));
    if (target.length + targetTeams.length === 0) { toast.info('Este programa no tiene clientes activos.'); return; }
    setCancelling({ programName: prog?.name || 'Programa', assignments: target, teams: targetTeams.map(t => ({ id: t.id, name: teamName(t) })) });
  };

  const clientName = (id) => fullName(clients.find(c => String(c.id) === String(id))) || `Cliente #${id}`;

  const inFolder = (p, key) => {
    if (key === 'none') {
      const t = getTagIds(p);
      return t.groupIds.length === 0 && t.subgroupIds.length === 0 && t.clientIds.length === 0;
    }
    if (key.startsWith('g:')) return workoutTaggedWith(p, key.slice(2), subgroups);
    if (key.startsWith('c:')) return getTagIds(p).clientIds.includes(key.slice(2));
    return true;
  };

  const folderSections = useMemo(
    () => buildFolderSections(programs, groups, subgroups, clients),
    [programs, groups, subgroups, clients]
  );

  const folderLabel = (() => {
    if (folder === 'all') return 'Todos los programas';
    if (folder === 'none') return 'Sin etiquetar';
    if (folder.startsWith('c:')) return fullName(clients.find(c => String(c.id) === folder.slice(2))) || 'Cliente';
    return groupDisplayName(folder.slice(2), groups, subgroups) || 'Grupo';
  })();

  const filtered = useMemo(() => {
    let result = programs;
    if (folder !== 'all') result = result.filter(p => inFolder(p, folder));
    if (search.trim()) {
      const q = stripAccents(search);
      result = result.filter(p => stripAccents(p.name).includes(q) || stripAccents(p.description).includes(q));
    }
    const sorted = [...result];
    if (sortOrder === 'name') sorted.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));
    else {
      const field = sortOrder === 'updated' ? 'updatedAt' : 'createdAt';
      sorted.sort((a, b) => new Date(b[field] || 0) - new Date(a[field] || 0));
    }
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programs, search, sortOrder, folder, subgroups]);

  const visible = showAll ? filtered : filtered.slice(0, PAGE_SIZE);
  const allVisibleSelected = visible.length > 0 && visible.every(p => selectedIds.includes(p.id));

  const trackRows = useMemo(() => assignments
    .filter(a => (a.status === 'active' || a.status === 'completed') && !teams.some(t => t.id === a.teamAssignmentId))
    .sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || ''))), [assignments, teams]);

  if (showBuilder) {
    return (
      <ProgramBuilderView
        editingProgram={editingProgram}
        onClose={() => { setShowBuilder(false); setEditingProgram(null); }}
        onSave={loadData}
      />
    );
  }

  const renderItem = (p) => {
    const chips = workoutTagChips(p, groups, subgroups, clients);
    const selected = selectedIds.includes(p.id);
    const active = looseOf(p.id).length;
    const itsTeams = teamsOf(p.id);
    const sessions = sessionsOf(p);
    return (
      <li key={p.id} className={`wl__item ${selected ? 'wl__item--selected' : ''}`} onClick={() => setPreviewProgram(p)}>
        <div className="wl__cell wl__cell--main">
          <input
            type="checkbox"
            className="wl__check"
            checked={selected}
            onChange={() => toggleSelected(p.id)}
            onClick={e => e.stopPropagation()}
            aria-label={`Seleccionar ${p.name}`}
          />
          <div className="wl__main-text">
            <div className="wl__name-row">
              <button type="button" className="wl__name" onClick={e => { e.stopPropagation(); setPreviewProgram(p); }}>
                {p.name || 'Sin nombre'}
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
        <p className={`wl__cell wl__desc ${p.description ? '' : 'wl__desc--empty'}`}>{p.description || 'Sin descripción'}</p>
        <p className="wl__cell wl__date">
          {p.durationWeeks} sem. · {sessions} sesion{sessions === 1 ? '' : 'es'}
          {active > 0 && ` · ${active} activo${active === 1 ? '' : 's'}`}
          {itsTeams.map(t => (
            <span key={t.id} className="pm__team" title={`Lo tiene el equipo ${teamName(t)}`}> · <Users size={12} strokeWidth={2} aria-hidden="true" /> {teamName(t).split(' › ').pop()}</span>
          ))}
        </p>
        <div className="wl__cell wl__actions" onClick={e => e.stopPropagation()}>
          <button type="button" className="wl__btn wl__btn--primary" onClick={() => setAssignProgramIds([p.id])}>
            <Send size={14} strokeWidth={2} aria-hidden="true" />
            Asignar
          </button>
          <button type="button" className="wl__btn" onClick={() => handleOpenEdit(p)}>
            <Pencil size={14} strokeWidth={2} aria-hidden="true" />
            Editar
          </button>
          <div className="wl__extra">
            <button type="button" className="wl__btn wl__btn--icon" onClick={() => handleDuplicate(p)} title="Crear una copia de este programa" aria-label={`Duplicar ${p.name}`}>
              <Copy size={15} strokeWidth={2} aria-hidden="true" />
            </button>
            {active + itsTeams.length > 0 && (
              <button type="button" className="wl__btn wl__btn--icon" onClick={() => askCancel(p.id)} title="Cancelar el programa a quienes lo tienen" aria-label={`Cancelar ${p.name}`}>
                <Ban size={15} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
            <button type="button" className="wl__btn wl__btn--icon wl__btn--danger" onClick={() => handleDelete(p)} title="Eliminar definitivamente" aria-label={`Eliminar ${p.name}`}>
              <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </li>
    );
  };

  return (
    <section className="cm wl-page" aria-label="Entrenamientos: programas">
      <PageHeader
        title="Entrenamientos"
        actions={
          <>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={() => navigate(catalogPath('grupos'))} title="Gestionar grupos y subgrupos en Ajustes → Catálogos">
              <Tags size={16} strokeWidth={2} aria-hidden="true" />
              <span className="ph__btn-label">Grupos</span>
            </button>
            <button type="button" className="ph__btn" onClick={handleOpenCreate}>
              <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
              Crear programa
            </button>
          </>
        }
      >
        <TrainingTabs />
        <div className="ph__search">
          <Search size={16} strokeWidth={2} aria-hidden="true" />
          <input
            type="search"
            placeholder="Buscar programa por nombre o descripción…"
            value={search}
            onChange={e => { setSearch(e.target.value); setShowAll(false); }}
            aria-label="Buscar programas"
          />
        </div>
      </PageHeader>

      {loading ? (
        <p className="wl__state" role="status">Cargando programas…</p>
      ) : errorMsg ? (
        <div className="wl__state wl__state--error" role="alert">
          <p>No se pudieron cargar los programas: {errorMsg}</p>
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
                <strong>{folderLabel}</strong> · {filtered.length} programa{filtered.length === 1 ? '' : 's'}
              </p>

              {selectedIds.length > 0 && (
                <div className="wl__bulk">
                  <span>{selectedIds.length} seleccionado{selectedIds.length === 1 ? '' : 's'}</span>
                  <button type="button" className="wl__btn wl__btn--primary" onClick={() => setAssignProgramIds(selectedIds)}>Asignar seleccionados</button>
                  <button type="button" className="wl__btn wl__btn--danger" onClick={handleBulkDelete}>Eliminar seleccionados</button>
                </div>
              )}

              <div className="wl__tools">
                <label className="wl__select-all">
                  <input type="checkbox" checked={allVisibleSelected} onChange={() => setSelectedIds(allVisibleSelected ? [] : visible.map(p => p.id))} />
                  Seleccionar todos
                </label>
                <select className="wl__sort" value={sortOrder} onChange={e => setSortOrder(e.target.value)} aria-label="Ordenar programas">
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
                <p>{programs.length === 0 ? 'Todavía no hay programas.' : 'No hay programas con este filtro.'}</p>
                <span>{programs.length === 0 ? 'Crea el primero con "Crear programa".' : 'Prueba con otro grupo o cambia la búsqueda.'}</span>
              </div>
            ) : (
              <>
                {view === 'rows' && (
                  <div className="wl__rows-head" aria-hidden="true">
                    <span>Programa</span>
                    <span>Descripción</span>
                    <span>Estructura</span>
                    <span>Acciones</span>
                  </div>
                )}
                <ul className={`wl__list wl__list--${view}`} aria-label="Programas">
                  {visible.map(renderItem)}
                </ul>
                {!showAll && filtered.length > PAGE_SIZE && (
                  <button type="button" className="wl__btn wl__more" onClick={() => setShowAll(true)}>
                    Ver todos ({filtered.length - PAGE_SIZE} más)
                  </button>
                )}
              </>
            )}

            {/* Clientes con un programa asignado y su progreso */}
            <section className="pm__track" aria-label="Seguimiento de planificación">
              <h3 className="pm__track-title">Clientes y equipos con programa</h3>
              {trackRows.length + teams.length === 0 ? (
                <p className="pm__track-empty">Ningún cliente tiene un programa asignado.</p>
              ) : (
                <ul className="pm__track-list">
                  {teams.map(t => {
                    const prog = programs.find(p => String(p.id) === String(t.programId));
                    const members = assignments.filter(a => a.teamAssignmentId === t.id && a.status !== 'cancelled');
                    const pct = members.length ? Math.round(members.reduce((n, a) => n + (Number(a.progressPercentage) || 0), 0) / members.length) : 0;
                    const end = endKey(t.startDate, prog?.durationWeeks);
                    return (
                      <li key={t.id} className="pm__track-row">
                        <span className="pm__track-who"><Users size={14} strokeWidth={2} className="pm__team-icon" aria-hidden="true" /> {teamName(t)} <span className="pm__team-n">({members.length})</span></span>
                        <span className="pm__track-prog">{prog?.name || t.name || 'Programa eliminado'}</span>
                        <span className="pm__track-dates">{formatDayKey(t.startDate)} → {end ? formatDayKey(end) : '—'}</span>
                        <span className="pm__track-bar" title={`${pct} % de media`}>
                          <span className="pm__progress-bar-wrap"><span className="pm__progress-bar-fill" style={{ width: `${pct}%` }} /></span>
                          <span className="pm__track-pct">{pct} %</span>
                        </span>
                        <button type="button" className="wl__btn" onClick={() => askCancel(t.programId, [], [t])} aria-label={`Cancelar el programa a ${teamName(t)}`}>Cancelar</button>
                      </li>
                    );
                  })}
                  {trackRows.map(a => {
                    const prog = programs.find(p => String(p.id) === String(a.programId));
                    const pct = Number(a.progressPercentage) || 0;
                    const end = a.endDate || endKey(a.startDate, prog?.durationWeeks);
                    return (
                      <li key={a.id} className="pm__track-row">
                        <span className="pm__track-who">{clientName(a.clientId)}</span>
                        <span className="pm__track-prog">{prog?.name || 'Programa eliminado'}</span>
                        <span className="pm__track-dates">{a.startDate ? formatDayKey(a.startDate) : '—'} → {end ? formatDayKey(end) : '—'}</span>
                        <span className="pm__track-bar" title={`${pct} %`}>
                          <span className="pm__progress-bar-wrap"><span className="pm__progress-bar-fill" style={{ width: `${pct}%` }} /></span>
                          <span className="pm__track-pct">{pct} %</span>
                        </span>
                        {a.status === 'active'
                          ? <button type="button" className="wl__btn" onClick={() => askCancel(a.programId, [a])}>Cancelar</button>
                          : <span className="pm__track-done">Completado</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {previewProgram && (
        <ProgramPreviewModal
          program={previewProgram}
          activeAssignments={looseOf(previewProgram.id).length}
          teams={teamsOf(previewProgram.id).map(teamName)}
          onClose={() => setPreviewProgram(null)}
          onEdit={() => handleOpenEdit(previewProgram)}
          onDuplicate={() => { handleDuplicate(previewProgram); setPreviewProgram(null); }}
          onAssign={() => { setAssignProgramIds([previewProgram.id]); setPreviewProgram(null); }}
          onCancel={() => { const p = previewProgram; setPreviewProgram(null); askCancel(p.id); }}
        />
      )}

      {assignProgramIds && (
        <ProgramAssignmentModal
          programIds={assignProgramIds}
          onClose={() => setAssignProgramIds(null)}
          onSave={() => { setAssignProgramIds(null); setSelectedIds([]); loadData(); }}
        />
      )}

      {cancelling && (
        <ProgramCancelModal
          programName={cancelling.programName}
          assignments={cancelling.assignments}
          teams={cancelling.teams}
          clients={clients}
          onClose={() => setCancelling(null)}
          onDone={loadData}
        />
      )}
    </section>
  );
}
