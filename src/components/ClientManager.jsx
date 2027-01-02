import { useState, useEffect, useMemo, useRef } from 'react';
import { storage } from '../services/storage';
import { toast } from '../utils/toast';
import { firestoreService } from '../services/firestoreService';
import { formatDate } from '../utils/dateUtils';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Tags, Plus, ArrowLeft, Pencil, Trash2, Search, X, ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react';
import PageHeader from './ui/PageHeader';
import ClientHistory from './history/ClientHistory';
import ClientSeguimiento from './tracking/ClientSeguimiento';
import { latestAssessment } from '../utils/assessments';
import AssessmentForm from './assessment/AssessmentForm';
import AssessmentPdfViewer from './assessment/AssessmentPdfViewer';
import ValoracionTab from './assessment/ValoracionTab';
import AssessmentTabLine from './assessment/AssessmentTabLine';
import GroupTreeSelect from './ui/GroupTreeSelect';
import ClientGroupManager from './ClientGroupManager';
import ClientFormModal from './ClientFormModal';
import SegmentedControl from './ui/SegmentedControl';
import FilterSelect from './ui/FilterSelect';
import { ClientCards, ClientTable, fullName } from './ClientListViews';
import { buildClientsOverview } from '../utils/clientsOverview';
import { CLIENT_STATES, clientStateOf } from '../utils/clientState';
import { appendStateLog } from '../utils/timeline';
import { adherence30, clientSessionEvents, nextSession } from '../utils/clientSummary';
import { formatShortDay } from './today/todayUtils';
import ClientStateChip from './ui/ClientStateChip';
import ClientStateDialog from './ClientStateDialog';
import MessageButtons from './ui/MessageButtons';
import { useStoredState } from '../hooks/useStoredState';
import { useViewState } from '../hooks/useViewState';
import { toDateKey } from '../utils/dateUtils';
import { useAuth } from '../contexts/AuthProvider';
import { loadGroupCatalog, getClientGroupIds, getClientSubgroupIds, clientInGroup, groupDisplayName } from '../utils/clientGroups';
import './ClientManager.css';
import { overlayCloseProps } from '../utils/overlayClose';
import { createInvite } from '../services/invitations';
import { sessionService } from '../services/session';
import { buildInviteLink } from '../utils/invite';
import ResultSummary from './ResultSummary';
import { coachFeedbackOf, isReviewed } from '../utils/workoutResult';

const TABS = [
  { id: 'seguimiento', label: 'Seguimiento' },
  { id: 'valoracion', label: 'Valoración' },
  { id: 'historial', label: 'Historial y programas' },
];

/* ─── Helpers ─────────────────────────────────────────────── */

function stripAccents(str) {
  if (!str) return '';
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function calculateAge(birthDateString) {
  if (!birthDateString) return '';
  const today = new Date();
  const birthDate = new Date(birthDateString);
  if (Number.isNaN(birthDate.getTime())) return '';
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
}

/* ─── Componente: Ficha Detallada del Cliente ────────────── */
function ClientDetail({
  clientId,
  onClose,
  onEdit,
  onDelete,
  groups,
  subgroups,
  reloadKey,
  onChangeState,
  neighbors = null,
  onNavigate,
  onMissing
}) {
  const { userProfile } = useAuth();

  const [client, setClient] = useState(null);
  const [linkedAccount, setLinkedAccount] = useState(null);
  // Enlace de invitación para que el deportista cree su cuenta (createInvite).
  const [inviteLink, setInviteLink] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteCopied, setInviteCopied] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef(null);
  useEffect(() => {
    if (!moreOpen) return undefined;
    const close = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !moreRef.current?.contains(e.target)) setMoreOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [moreOpen]);
  // La pestaña va en la URL: ?cliente=ID&tab=valoracion. Los enlaces antiguos
  // (?pestana=marcas, cargas...) siguen abriendo la pestaña que corresponde.
  const [tabParams, setTabParams] = useSearchParams();
  const legacyTab = { marcas: 'seguimiento', valoraciones: 'valoracion', seguimiento: 'seguimiento', cargas: 'seguimiento' }[tabParams.get('pestana')];
  // Se abre en Seguimiento. Los ids antiguos (resumen, programas) siguen valiendo.
  const requestedTab = { resumen: 'seguimiento', programas: 'historial' }[tabParams.get('tab')] || tabParams.get('tab') || legacyTab || 'seguimiento';
  const activeTab = TABS.some(t => t.id === requestedTab) ? requestedTab : 'seguimiento';
  const { state: navState } = useLocation(); // lista de las flechas ‹ ›
  const setActiveTab = (id) => {
    if (id === activeTab) return;
    setTabParams(prev => {
      const next = new URLSearchParams(prev);
      next.delete('pestana');
      if (id === 'seguimiento') next.delete('tab'); else next.set('tab', id);
      return next;
    }, { state: navState });
  };
  // Valoraciones del cliente ({ id, list, error }): las usan la cabecera
  // (deporte y posición de la última), la línea de las pestañas y Valoración.
  const [assessmentData, setAssessmentData] = useState(null);
  const assessments = assessmentData?.id === clientId ? assessmentData.list : null;
  // Formulario de valoración abierto ({ section }) y recarga de la pestaña al cerrarlo
  const [assessmentForm, setAssessmentForm] = useState(null);
  const [assessmentReload, setAssessmentReload] = useState(0);
  const [pdfView, setPdfView] = useState(null);
  const openAssessmentPdf = async (assessment, mode) => {
    if (mode === 'view') { setPdfView(assessment); return; }
    try {
      const { downloadAssessmentPdf } = await import('../utils/assessmentPdf');
      downloadAssessmentPdf(assessment, { client, coachName: coachLabel === 'Sin asignar' ? '' : coachLabel });
    } catch (err) {
      console.error(err);
      toast.error('No se pudo generar el PDF');
    }
  };
  useEffect(() => {
    let cancelled = false;
    storage.getAssessments(clientId)
      .then(list => { if (!cancelled) setAssessmentData({ id: clientId, list }); })
      .catch(err => { console.error('Error cargando las valoraciones', err); if (!cancelled) setAssessmentData({ id: clientId, list: null, error: true }); });
    return () => { cancelled = true; };
  }, [clientId, assessmentReload]);
  // Workouts data
  const [workouts, setWorkouts] = useState([]);
  const [results, setResults] = useState([]);
  const [sessionsReload, setSessionsReload] = useState(0);
  const [editingFeedbackId, setEditingFeedbackId] = useState(null);
  const [feedbackText, setFeedbackText] = useState('');

  // Al pasar a otro cliente no se quedan a la vista las sesiones del anterior.
  useEffect(() => { setWorkouts([]); setResults([]); }, [clientId]);

  // Cargar cliente y su historial
  useEffect(() => {
    let alive = true;
    async function loadClientData() {
      const [c, assigns, res] = await Promise.all([
        storage.getClientById(clientId),
        storage.getWorkoutAssignments(clientId),
        storage.getWorkoutResults(clientId),
      ]);
      if (!alive) return;
      if (!c) { onMissing(); return; }
      setClient(c);
      setWorkouts(assigns);
      setResults(res);
    }
    loadClientData().catch(err => { console.error('Error cargando la ficha', err); });
    // reloadKey cambia al guardar la ficha desde "Editar perfil": así la vista
    // de detalle se actualiza en vez de seguir enseñando los datos de antes.
    return () => { alive = false; };
  }, [clientId, reloadKey, sessionsReload]);

  // Cuenta de acceso vinculada a esta ficha. Se lee el documento concreto
  // (no un listado): las reglas permiten "get" de /users a cualquier coach,
  // pero "list" solo al owner.
  useEffect(() => {
    if (!client?.linkedUserId) {
      setLinkedAccount(null);
      return;
    }
    firestoreService.getDocument('users', String(client.linkedUserId))
      .then(setLinkedAccount)
      .catch(err => {
        console.error('Error cargando la cuenta vinculada', err);
        setLinkedAccount(null);
      });
  }, [client?.linkedUserId]);

  async function handleCreateInvite() {
    setInviteError('');
    setInviteCopied(false);
    if (!client?.email) {
      setInviteError('Añade un email a la ficha (Editar perfil) antes de generar la invitación.');
      return;
    }
    setInviteLoading(true);
    try {
      const { token } = await createInvite({
        orgId: client.orgId || sessionService.getOrgId(),
        clientId: String(clientId),
        email: client.email,
      });
      setInviteLink(buildInviteLink(token));
    } catch (err) {
      setInviteError(err.message || 'No se pudo generar la invitación.');
    } finally {
      setInviteLoading(false);
    }
  }

  async function handleCopyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setInviteCopied(true);
    } catch {
      setInviteError('No se pudo copiar automáticamente: selecciona el enlace y cópialo.');
    }
  }

  // Manejador Feedback
  async function handleSaveFeedback(resultId) {
    try {
      const saved = await storage.saveWorkoutFeedback(resultId, feedbackText, userProfile?.fullName || userProfile?.email || '');
      toast.success('Feedback guardado');
      setResults(prev => prev.map(r => r.id === resultId ? saved : r));
      setEditingFeedbackId(null);
      setFeedbackText('');
    } catch (err) {
      toast.error("Error guardando feedback: " + err.message);
    }
  }

  async function handleMarkReviewed(resultId) {
    try {
      const saved = await storage.markWorkoutResultReviewed(resultId, userProfile?.fullName || userProfile?.email || '');
      toast.success('Sesión marcada como vista');
      setResults(prev => prev.map(r => r.id === resultId ? saved : r));
    } catch (err) {
      toast.error('No se pudo marcar como vista: ' + err.message);
    }
  }

  if (!client) {
    return <div className="cm__placeholder"><p>Cargando información del cliente...</p></div>;
  }

  // Grupos sin repetir: si está en un subgrupo se enseña solo su ruta
  // ("Tolosa Eskubaloia › 1ª Nacional"), no el grupo y la ruta a la vez.
  const subIds = getClientSubgroupIds(client).map(String);
  const parentsWithSub = new Set(subIds.map(id => String((subgroups.find(x => String(x.id) === id) || {}).categoryId)));
  const groupPath = [
    ...getClientGroupIds(client).filter(id => !parentsWithSub.has(String(id))),
    ...subIds,
  ].map(id => groupDisplayName(id, groups, subgroups)).filter(Boolean).join(' · ');

  const age = calculateAge(client.birthDate);
  const hs = latestAssessment(assessments)?.sections?.sport || {};
  const sportLine = [hs.sport || client.sport, hs.position || client.position].filter(v => typeof v === 'string' && v.trim()).map(v => v.trim());
  const dataLine = [...sportLine, ...(age !== '' && age > 0 ? [`${age} años`] : [])].join(' · ');
  // El entrenador que no es owner solo ve sus propias fichas: el nombre es el suyo.
  const coachLabel = client.coachId && (userProfile?.uid === client.coachId || userProfile?.id === client.coachId)
    ? (userProfile?.fullName || userProfile?.email || 'Tú')
    : 'Sin asignar';

  // Adherencia y próxima sesión: texto pequeño a la derecha de las pestañas.
  const todayKey = toDateKey(new Date());
  const sessionEvents = clientSessionEvents(workouts, results, todayKey);
  const adherence = adherence30(sessionEvents, todayKey);
  const upcoming = nextSession(sessionEvents, todayKey);
  const sessionFacts = [
    adherence && `Adherencia 30 días: ${adherence.pct} %`,
    upcoming && `Próxima sesión: ${upcoming.date === todayKey ? 'hoy' : formatShortDay(upcoming.date)}`,
  ].filter(Boolean);

  // Formulario de valoración a pantalla completa: sustituye a la cabecera y las pestañas.
  if (assessmentForm) {
    return (
      <div className="cm__detail">
        <AssessmentForm
          client={client}
          options={assessmentForm}
          onClose={() => { setAssessmentForm(null); setAssessmentReload(n => n + 1); }}
          onSaved={(saved, patched) => { if (patched) setClient(patched); setAssessmentForm(null); setAssessmentReload(n => n + 1); openAssessmentPdf(saved, 'view'); }}
        />
      </div>
    );
  }

  return (
    <div className="cm__detail">
      {pdfView && <AssessmentPdfViewer assessment={pdfView} client={client} coachName={coachLabel === 'Sin asignar' ? '' : coachLabel} onClose={() => setPdfView(null)} />}
      {/* Cabecera de Ficha: nombre con flechas, una línea de datos y, a la
          derecha, Volver, Editar perfil y el menú "…" (Eliminar). */}
      <PageHeader
        className="ph--two cm__ficha-head"
        title={
          <span className="cm__ficha-title">
            {neighbors && (
              <button type="button" className="cm__ficha-arrow" onClick={() => neighbors.prev && onNavigate(neighbors.prev)} disabled={!neighbors.prev} aria-label="Cliente anterior" title="Cliente anterior">
                <ChevronLeft size={18} strokeWidth={2.25} aria-hidden="true" />
              </button>
            )}
            <span>{client.firstName} {client.lastName}</span>
            <ClientStateChip client={client} className="cm__ficha-state" />
            {dataLine && <span className="cm__ficha-data">{dataLine}</span>}
            {neighbors && (
              <button type="button" className="cm__ficha-arrow" onClick={() => neighbors.next && onNavigate(neighbors.next)} disabled={!neighbors.next} aria-label="Cliente siguiente" title="Cliente siguiente">
                <ChevronRight size={18} strokeWidth={2.25} aria-hidden="true" />
              </button>
            )}
          </span>
        }
        subtitle={
          <>
            {groupPath && <span className="cm__idline">{groupPath}</span>}
          </>
        }
        leading={client.image ? (
          <img src={client.image} alt="" className="ph__avatar" />
        ) : (
          <span className="ph__avatar" aria-hidden="true">{(client.firstName || '?')[0]}</span>
        )}
        actions={
          <>
            <MessageButtons client={client} template="free" round className="cm__msg" />
            <button type="button" className="ph__btn ph__btn--ghost" onClick={onClose} title="Volver a la lista de clientes">
              <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
              <span className="ph__btn-label">Volver</span>
            </button>
            <button type="button" className="ph__btn" onClick={() => onEdit(client)}>
              <Pencil size={16} strokeWidth={2} aria-hidden="true" />
              Editar perfil
            </button>
            <div className="cm__more" ref={moreRef}>
              <button type="button" className="ph__btn ph__btn--ghost cm__more-btn" aria-label="Más acciones" aria-haspopup="menu" aria-expanded={moreOpen} onClick={() => setMoreOpen(o => !o)}>
                <MoreHorizontal size={18} strokeWidth={2} aria-hidden="true" />
              </button>
              {moreOpen && (
                <div className="cm__more-menu" role="menu">
                  <div className="cm__account" role="group" aria-label="Cuenta de acceso">
                    <span className="cm__account-title">Cuenta de acceso</span>
                    <span className="cm__account-state">
                      {client.linkedUserId
                        ? (linkedAccount ? `Vinculada · ${linkedAccount.email}` : 'Vinculada')
                        : 'Sin vincular'}
                    </span>
                    {!client.linkedUserId && (
                      <div className="cm__invite">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={handleCreateInvite} disabled={inviteLoading}>
                          {inviteLoading ? 'Generando…' : (inviteLink ? 'Generar un enlace nuevo' : 'Generar enlace de invitación')}
                        </button>
                        {inviteLink && (
                          <>
                            <div className="cm__invite-row">
                              <input className="cm__invite-input" type="text" readOnly value={inviteLink} aria-label="Enlace de invitación" onFocus={e => e.target.select()} />
                              <button type="button" className="btn btn-primary btn-sm" onClick={handleCopyInvite}>
                                {inviteCopied ? 'Copiado' : 'Copiar'}
                              </button>
                            </div>
                            <span className="cm__invite-hint" role="status">Envíaselo al deportista. Caduca en 7 días; generar uno nuevo anula el anterior.</span>
                          </>
                        )}
                        {inviteError && <span className="cm__invite-error" role="alert">{inviteError}</span>}
                      </div>
                    )}
                  </div>
                  <div className="cm__account" role="group" aria-label="Estado del cliente">
                    <span className="cm__account-title">Estado</span>
                    <div className="cm__states">
                      {CLIENT_STATES.map(st => (
                        <button key={st.value} type="button" role="menuitemradio" aria-checked={clientStateOf(client) === st.value}
                          className={`cm__state-btn ${clientStateOf(client) === st.value ? 'cm__state-btn--on' : ''}`}
                          onClick={() => { setMoreOpen(false); if (clientStateOf(client) !== st.value) onChangeState(client, st.value); }}>
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button type="button" role="menuitem" className="cm__more-item cm__more-item--danger" onClick={() => { setMoreOpen(false); onDelete(client); }}>
                    <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                    Eliminar cliente
                  </button>
                </div>
              )}
            </div>
          </>
        }
      />

      <div className="cm__detail-body">
      {/* Pestañas (la activa va en la URL: ?tab=) */}
      <div className={`cm__detail-tabs ${activeTab === 'valoracion' ? 'cm__detail-tabs--wide' : ''}`}>
        <div className="cm__detail-tablist" role="tablist" aria-label="Secciones de la ficha">
        {TABS.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`cm-tab-${t.id}`}
            aria-selected={activeTab === t.id}
            aria-controls="cm-tabpanel"
            className={`cm__detail-tab-btn ${activeTab === t.id ? 'cm__detail-tab-btn--active' : ''}`}
            onClick={() => setActiveTab(t.id)}
          >
            {t.label}
          </button>
        ))}
        </div>
        {activeTab === 'valoracion' && <AssessmentTabLine key={client.id} assessments={assessments} onOpenForm={setAssessmentForm} onPdf={openAssessmentPdf} />}
        {activeTab !== 'valoracion' && sessionFacts.length > 0 && <p className="cm__facts">{sessionFacts.map(f => <span key={f}>{f}</span>)}</p>}
      </div>

      {/* Contenido de la pestaña */}
      <div className="cm__detail-tab-content" id="cm-tabpanel" role="tabpanel" aria-labelledby={`cm-tab-${activeTab}`}>
        {activeTab === 'valoracion' && (
          <ValoracionTab client={client} assessments={assessments} error={assessmentData?.id === clientId && !!assessmentData.error} onRetry={() => setAssessmentReload(n => n + 1)} onOpenForm={setAssessmentForm} />
        )}

        {activeTab === 'seguimiento' && <ClientSeguimiento key={client.id} client={client} />}

        {activeTab === 'historial' && (
          <ClientHistory client={client} onChanged={() => setSessionsReload(n => n + 1)} listView={(
          <div className="cm__workouts-list" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {results.filter(r => r.status === 'completed' || r.status === 'submitted').sort((a, b) => new Date(b.performedAt || b.createdAt) - new Date(a.performedAt || a.createdAt)).map(res => {
              const assign = workouts.find(w => w.id === res.workoutAssignmentId);
              const isFree = !assign;
              
              return (
                <div key={res.id} className="el__card" style={{ padding: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '1rem' }}>
                        {isFree ? `${res.freeSessionTitle || 'Sesión libre'}${res.freeSessionActivityType ? ` (${res.freeSessionActivityType})` : ''}` : (assign?.plannedSnapshot?.name || 'Sesión Programada')}
                      </h4>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        Completada el {formatDate(res.performedAt || res.createdAt)}
                        {res.durationMinutes ? ` · ${res.durationMinutes} min` : ''}
                      </span>
                    </div>
                  </div>
                  
                  <ResultSummary result={res} />

                  {/* Feedback del entrenador */}
                  <div style={{ marginTop: '12px', padding: '12px', background: 'var(--off-white)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)' }}>
                    <h5 style={{ margin: '0 0 8px 0', fontSize: '0.8125rem', color: 'var(--gray-800)' }}>Feedback del entrenador</h5>
                    
                    {editingFeedbackId === res.id ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <textarea
                          className="el__input el__input--textarea"
                          rows="3"
                          value={feedbackText}
                          onChange={e => setFeedbackText(e.target.value)}
                          placeholder="Escribe el feedback cualitativo para el cliente..."
                          aria-label="Feedback para el deportista"
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                          <button className="el__btn el__btn--ghost" onClick={() => setEditingFeedbackId(null)} style={{ padding: '4px 12px', fontSize: '0.75rem' }}>Cancelar</button>
                          <button className="el__btn el__btn--primary" onClick={() => handleSaveFeedback(res.id)} style={{ padding: '4px 12px', fontSize: '0.75rem' }}>Guardar</button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        {coachFeedbackOf(res) ? (
                          <>
                            <p style={{ margin: '0 0 8px 0', fontSize: '0.875rem', color: 'var(--gray-700)' }}>{coachFeedbackOf(res)}</p>
                            <button className="el__btn el__btn--ghost" onClick={() => { setEditingFeedbackId(res.id); setFeedbackText(coachFeedbackOf(res)); }} style={{ padding: '4px 8px', fontSize: '0.75rem' }}>
                              Editar feedback
                            </button>
                          </>
                        ) : (
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <button className="el__btn el__btn--ghost" onClick={() => { setEditingFeedbackId(res.id); setFeedbackText(''); }} style={{ padding: '4px 8px', fontSize: '0.75rem' }}>
                              + Añadir feedback
                            </button>
                            {!isReviewed(res) && (
                              <button className="el__btn el__btn--ghost" onClick={() => handleMarkReviewed(res.id)} style={{ padding: '4px 8px', fontSize: '0.75rem' }}>
                                Marcar como vista
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {results.filter(r => r.status === 'completed' || r.status === 'submitted').length === 0 && (
              <div className="cm__placeholder">
                <p>Este cliente no tiene sesiones completadas.</p>
              </div>
            )}
          </div>
          )} />
        )}
      </div>
      </div>
    </div>
  );
}

/* ─── Componente Principal (ClientManager) ────────────────── */
export default function ClientManager() {
  const { userProfile } = useAuth();
  const isOwner = userProfile?.role === 'owner';

  const [clients, setClients] = useState([]);
  const [coaches, setCoaches] = useState([]);
  const [groups, setGroups] = useState([]);
  const [subgroups, setSubgroups] = useState([]);

  /* Búsqueda, filtros y ordenación */
  const [search, setSearch] = useViewState('clientes.busqueda', '');
  const [selectedGroupFilter, setSelectedGroupFilter] = useViewState('clientes.grupo', 'Todos');
  const [selectedCoachFilter, setSelectedCoachFilter] = useViewState('clientes.entrenador', 'Todos');
  // Estado: por defecto solo Activos (los de pausa o baja se ven con este filtro).
  const [stateFilter, setStateFilter] = useStoredState('julit.clientes.estado', 'all');
  const [stateChange, setStateChange] = useState(null); // { client, state }
  // Vista elegida (tarjetas o lista): se recuerda en este navegador. "Cargas"
  // es una tercera pantalla que no se recuerda.
  const [vista, setVista] = useStoredState('julit.clientes.vista', 'tarjetas');
  // Orden elegido (desplegable "Orden" o columna de la lista): se recuerda.
  const [sort, setSort] = useStoredState('julit.clientes.orden', { key: 'name', dir: 'asc' });
  const [showGroups, setShowGroups] = useState(false);
  const [overview, setOverview] = useState(null);

  /* Ficha abierta: va en la URL (/coach/clients?cliente=<id>) para que otras
     pantallas (Hoy) puedan abrir una ficha concreta y "atrás" la cierre. */
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedClientId = searchParams.get('cliente');
  const closeClient = (options) => setSearchParams({}, options);
  // Orden de la lista desde la que se abrió la ficha (para las flechas ‹ ›):
  // viaja en el historial, así sigue ahí con atrás y adelante. Con un enlace
  // directo no hay lista y no hay flechas.
  const { state: navState } = useLocation();
  const navList = navState?.navList || null;
  const openFromList = (id) => setSearchParams({ cliente: String(id) }, { state: { navList: filteredClients.map(c => String(c.id)) } });
  const goToClient = (id) => setSearchParams(prev => {
    const next = new URLSearchParams(prev);
    next.set('cliente', String(id));
    return next;
  }, { state: navState });

  /* Modales */
  const [showModal, setShowModal] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [deletingClient, setDeletingClient] = useState(null);
  const [confirmDeleteName, setConfirmDeleteName] = useState('');

  /* Formulario deportista */
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    birthDate: '',
    gender: '',
    phone: '',
    email: '',
    groupIds: [],
    subgroupIds: [],
    image: '',
    generalNotes: '',
    clientState: 'active'
  });
  const [formError, setFormError] = useState('');

  // Carga inicial
  async function loadData() {
    const dbClients = await storage.getClients();
    const groupCatalog = await loadGroupCatalog();

    setClients(dbClients);
    setGroups(groupCatalog.groups);
    setSubgroups(groupCatalog.subgroups);
    if (isOwner) {
      storage.getCoaches().then(setCoaches).catch(err => console.error('Error cargando entrenadores', err));
    }
  }

  useEffect(() => {
    loadData();
  }, [isOwner]);

  // Próxima sesión, programa y adherencia de cada cliente: tres consultas de
  // la organización en paralelo (no una por cliente).
  useEffect(() => {
    let cancelled = false;
    const today = toDateKey(new Date());
    const shift = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return toDateKey(d); };
    Promise.all([
      storage.getWorkoutAssignmentsInRange(shift(-30), shift(365)),
      storage.getProgramAssignments(),
      storage.getPrograms(),
    ]).then(([assignments, programAssignments, programs]) => {
      if (!cancelled) setOverview(buildClientsOverview({ assignments, programAssignments, programs }, today));
    }).catch(err => console.error('Error cargando el resumen de clientes', err));
    return () => { cancelled = true; };
  }, []);

  // Limpiar filtros
  const handleClearFilters = () => {
    setSearch('');
    setSelectedGroupFilter('Todos');
    setSelectedCoachFilter('Todos');
    setStateFilter('all');
  };

  const groupNames = (c) => [...getClientGroupIds(c), ...getClientSubgroupIds(c)]
    .map(id => groupDisplayName(id, groups, subgroups))
    .filter(Boolean);
  const groupLabel = (c) => groupNames(c).join(', ');

  const handleSort = (key) => setSort(prev => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));

  // Número de clientes de cada grupo y subgrupo (para el desplegable en árbol)
  const groupCounts = useMemo(() => {
    const out = {};
    [...groups, ...subgroups].forEach(x => { out[String(x.id)] = clients.filter(c => clientInGroup(c, x.id, subgroups)).length; });
    out.none = clients.filter(c => getClientGroupIds(c).length === 0 && getClientSubgroupIds(c).length === 0).length;
    return out;
  }, [clients, groups, subgroups]);

  const coachFilterOptions = useMemo(() => [
    ...coaches.map(c => ({ value: String(c.uid || c.id), label: c.fullName || c.email })),
    { value: 'none', label: 'Sin entrenador' },
  ], [coaches]);

  /* ── Lista de clientes filtrada ── */
  const filteredClients = useMemo(() => {
    let result = clients;

    // 1. Buscador
    if (search.trim()) {
      const query = stripAccents(search);
      result = result.filter(c => {
        const fName = stripAccents(c.firstName).includes(query);
        const lName = stripAccents(c.lastName).includes(query);
        const emailMatch = stripAccents(c.email).includes(query);

        const groupMatch = [...getClientGroupIds(c), ...getClientSubgroupIds(c)]
          .some(id => stripAccents(groupDisplayName(id, groups, subgroups) || '').includes(query));

        return fName || lName || emailMatch || groupMatch;
      });
    }

    // 2. Filtro Grupo (elegir un grupo incluye a los de sus subgrupos)
    if (selectedGroupFilter !== 'Todos') {
      result = result.filter(c => {
        if (selectedGroupFilter === 'none') {
          return getClientGroupIds(c).length === 0 && getClientSubgroupIds(c).length === 0;
        }
        return clientInGroup(c, selectedGroupFilter, subgroups);
      });
    }

    // 3. Filtro Estado
    if (stateFilter !== 'all') result = result.filter(c => clientStateOf(c) === stateFilter);

    // 4. Filtro Entrenador
    if (selectedCoachFilter !== 'Todos') {
      if (selectedCoachFilter === 'none') {
        result = result.filter(c => !c.coachId);
      } else {
        result = result.filter(c => String(c.coachId) === String(selectedCoachFilter));
      }
    }

    // 5. Ordenación (por columna; el nombre desempata)
    const dir = sort.dir === 'asc' ? 1 : -1;
    const byName = (a, b) => fullName(a).localeCompare(fullName(b), 'es');
    const info = (c) => overview?.[String(c.id)] || {};
    const text = {
      name: fullName,
      group: groupLabel,
      program: (c) => info(c).program || '',
    };
    const sorted = [...result];
    sorted.sort((a, b) => {
      let r = 0;
      if (sort.key === 'created') {
        r = String(a.createdAt || a.updatedAt || '').localeCompare(String(b.createdAt || b.updatedAt || ''));
      } else if (sort.key === 'next') {
        const x = info(a).nextDate || '9999';
        const y = info(b).nextDate || '9999';
        r = x.localeCompare(y);
      } else if (sort.key === 'adherence') {
        r = (info(a).pct ?? -1) - (info(b).pct ?? -1);
      } else {
        r = (text[sort.key] || fullName)(a).localeCompare((text[sort.key] || fullName)(b), 'es');
      }
      return r !== 0 ? r * dir : byName(a, b);
    });

    return sorted;
  }, [clients, search, selectedGroupFilter, stateFilter, selectedCoachFilter, sort, overview, groups, subgroups]);

  /* ── Procesamiento de Foto con Canvas y Fondo Blanco ── */
  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Por favor, selecciona una imagen válida.');
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      toast.error('La imagen original excede los 4MB. Elige un archivo más liviano.');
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

        // Fondo blanco neutro para transparencias
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);

        ctx.drawImage(img, 0, 0, width, height);

        const compressed = canvas.toDataURL('image/jpeg', 0.7);
        setForm(f => ({ ...f, image: compressed }));
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  /* ── Guardar Cliente ── */
  async function handleSubmitClient(e) {
    e.preventDefault();
    if (!form.firstName.trim() || !form.lastName.trim()) {
      setFormError('El nombre y los apellidos son obligatorios.');
      return;
    }

    const clientData = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      birthDate: form.birthDate,
      gender: form.gender,
      phone: form.phone.trim(),
      email: form.email.trim(),
      groupIds: form.groupIds,
      subgroupIds: form.subgroupIds,
      // El antiguo campo de un solo grupo queda sustituido por groupIds
      groupId: null,
      image: form.image,
      generalNotes: form.generalNotes.trim()
    };

    if (editingClient) {
      clientData.id = editingClient.id;
      if (editingClient.createdAt) clientData.createdAt = editingClient.createdAt; // Firestore rechaza undefined
    }

    // El estado se guarda aparte: pasar a En pausa o Baja pide confirmación.
    const wantState = form.clientState || 'active';
    const stateChanged = editingClient ? wantState !== clientStateOf(editingClient) : wantState !== 'active';
    if (editingClient && !stateChanged && editingClient.clientState) clientData.clientState = editingClient.clientState;
    if (!editingClient && stateChanged) clientData.clientState = wantState;
    if (editingClient && stateChanged && wantState === 'active') clientData.clientState = 'active';
    // Historial de estados (fase 12): se apunta aquí lo que se guarda ahora; pasar a En pausa o Baja se apunta al confirmar.
    if (stateChanged && (!editingClient || wantState === 'active')) clientData.clientStateLog = appendStateLog(editingClient?.clientStateLog, wantState, toDateKey(new Date()));

    try {
      const saved = await storage.saveClient(clientData);
      toast.success('Ficha guardada');
      if (editingClient && stateChanged && wantState !== 'active') setStateChange({ client: { ...editingClient, ...saved }, state: wantState });
      setClients(prev => {
        if (editingClient) {
          // Se mezcla con la ficha que había: el formulario no incluye campos
          // como el entrenador o la cuenta vinculada, que se guardan aparte.
          return prev.map(c => c.id === saved.id ? { ...c, ...saved } : c);
        } else {
          return [...prev, saved];
        }
      });
      handleCloseModal();
    } catch (err) {
      console.error(err);
      toast.error("No se ha podido guardar la imagen en local por falta de espacio. Se conservaron los datos del formulario.");
    }
  }

  const handleOpenCreateModal = () => {
    setEditingClient(null);
    setForm({
      firstName: '',
      lastName: '',
      birthDate: '',
      gender: '',
      phone: '',
      email: '',
      groupIds: [],
      subgroupIds: [],
      image: '',
      generalNotes: '',
      clientState: 'active'
    });
    setFormError('');
    setShowModal(true);
  };

  // "Nueva ficha" desde otra pantalla (Hoy › Invitar cliente): ?nuevo=1
  useEffect(() => {
    if (searchParams.get('nuevo') !== '1') return;
    setSearchParams({}, { replace: true });
    handleOpenCreateModal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleOpenEditModal = (c) => {
    setEditingClient(c);
    setForm({
      firstName: c.firstName || '',
      lastName: c.lastName || '',
      birthDate: c.birthDate || '',
      gender: c.gender || '',
      phone: c.phone || '',
      email: c.email || '',
      groupIds: getClientGroupIds(c),
      subgroupIds: getClientSubgroupIds(c),
      image: c.image || '',
      generalNotes: c.generalNotes || '',
      clientState: clientStateOf(c)
    });
    setFormError('');
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingClient(null);
    setFormError('');
  };

  // Guardar el nuevo estado (y, si se pidió, cancelar sus sesiones por delante).
  const applyClientState = async ({ client, state, cancelIds, reason }) => {
    const saved = await storage.saveClient({ ...client, clientState: state, clientStateLog: appendStateLog(client.clientStateLog, state, toDateKey(new Date())) });
    setClients(prev => prev.map(c => (c.id === saved.id ? { ...c, ...saved } : c)));
    let failed = 0;
    for (const id of cancelIds) {
      try { await storage.cancelWorkoutAssignment(id, reason, { byState: true }); } catch { failed += 1; }
    }
    if (failed) toast.error(`No se pudieron cancelar ${failed} sesiones.`);
    toast.success(`${fullName(saved)} ahora está ${CLIENT_STATES.find(x => x.value === state)?.label.toLowerCase()}${cancelIds.length ? ` y se cancelaron ${cancelIds.length - failed} sesiones` : ''}`);
  };
  const handleChangeState = (c, state) => {
    if (state === 'active') applyClientState({ client: c, state, cancelIds: [], reason: '' }).catch(err => toast.error('No se pudo cambiar el estado: ' + err.message));
    else setStateChange({ client: c, state });
  };

  const handleDeleteClientClick = (c) => {
    setDeletingClient(c);
    setConfirmDeleteName('');
  };

  const handleConfirmDelete = async () => {
    if (!deletingClient) return;
    if (confirmDeleteName.trim().toLowerCase() !== deletingClient.firstName.trim().toLowerCase()) {
      toast.error("Para confirmar, debes escribir exactamente el nombre del cliente.");
      return;
    }

    await storage.deleteClient(deletingClient.id);
    toast.success('Cliente eliminado');
    setClients(prev => prev.filter(c => c.id !== deletingClient.id));
    
    if (selectedClientId === String(deletingClient.id)) {
      closeClient({ replace: true }); // atrás no vuelve a una ficha borrada
    }
    setDeletingClient(null);
  };

  return (
    <section className="cm" aria-label="Gestor de Clientes">
      
      {selectedClientId ? (
        <ClientDetail
          clientId={selectedClientId}
          onClose={() => closeClient()}
          onMissing={() => { toast.error('Esa ficha ya no existe.'); closeClient({ replace: true }); }}
          onEdit={handleOpenEditModal}
          onDelete={handleDeleteClientClick}
          onChangeState={handleChangeState}
          groups={groups}
          subgroups={subgroups}
          reloadKey={clients.find(c => String(c.id) === selectedClientId)?.updatedAt}
          neighbors={(() => {
            const i = navList ? navList.indexOf(selectedClientId) : -1;
            return i < 0 ? null : { prev: navList[i - 1] || null, next: navList[i + 1] || null };
          })()}
          onNavigate={goToClient}
        />
      ) : (
        <>
          <PageHeader
            title={<>Clientes <span className="cm__count" aria-label={`${filteredClients.length} clientes`}>· {filteredClients.length}</span></>}
            actions={
              <>
                <button type="button" className="ph__btn" onClick={handleOpenCreateModal}>
                  <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
                  Añadir cliente
                </button>
              </>
            }
          />

          {/* Filtros: mismo alto y estilo (44 px) que en Entrenamientos y Ejercicios */}
          <div className="cm__toolbar">
            <div className="cm__search-wrap">
              <Search className="cm__search-icon" size={16} strokeWidth={2.25} aria-hidden="true" />
              <input
                type="text"
                className="cm__search"
                placeholder="Buscar cliente por nombre"
                value={search}
                onChange={e => setSearch(e.target.value)}
                aria-label="Buscar clientes"
              />
              {search && (
                <button type="button" className="cm__search-clear" onClick={() => setSearch('')} aria-label="Limpiar búsqueda">
                  <X size={12} strokeWidth={2.5} aria-hidden="true" />
                </button>
              )}
            </div>

            <GroupTreeSelect
              className="cm__filter"
              placeholder="Grupo"
              ariaLabel="Filtrar por grupo"
              groups={groups}
              subgroups={subgroups}
              counts={groupCounts}
              extra={[{ value: 'none', label: 'Sin grupo' }]}
              value={selectedGroupFilter === 'Todos' ? [] : [selectedGroupFilter]}
              onChange={v => setSelectedGroupFilter(v[0] || 'Todos')}
            />
            <button type="button" className="cm__org-btn" onClick={() => setShowGroups(true)}>
              <Tags size={15} strokeWidth={2} aria-hidden="true" />
              Organizar grupos
            </button>

            {isOwner && (
              <FilterSelect
                className="cm__filter"
                placeholder="Entrenador"
                searchPlaceholder="Buscar entrenador…"
                ariaLabel="Filtrar por entrenador"
                value={selectedCoachFilter === 'Todos' ? null : selectedCoachFilter}
                options={coachFilterOptions}
                onChange={v => setSelectedCoachFilter(v || 'Todos')}
              />
            )}

            <FilterSelect
              className="cm__filter"
              placeholder="Estado"
              ariaLabel="Filtrar por estado"
              clearable={false}
              value={stateFilter}
              options={[{ value: 'active', label: 'Activos' }, { value: 'paused', label: 'En pausa' }, { value: 'left', label: 'Baja' }, { value: 'all', label: 'Todos' }]}
              onChange={v => setStateFilter(v || 'all')}
            />

            <FilterSelect
              className="cm__filter cm__filter--sort"
              placeholder="Orden"
              ariaLabel="Orden"
              clearable={false}
              value={sort.key === 'name' && sort.dir === 'asc' ? 'az' : sort.key === 'created' && sort.dir === 'desc' ? 'recent' : null}
              options={[{ value: 'az', label: 'A-Z' }, { value: 'recent', label: 'Añadidos recientemente' }]}
              onChange={v => setSort(v === 'recent' ? { key: 'created', dir: 'desc' } : { key: 'name', dir: 'asc' })}
            />

            <SegmentedControl
              ariaLabel="Vista de clientes"
              options={[{ value: 'tarjetas', label: 'Tarjetas' }, { value: 'lista', label: 'Lista' }]}
              value={vista}
              onChange={setVista}
            />
          </div>

          {filteredClients.length === 0 ? (
            <div className="cm__empty">
              <p>{clients.length === 0 ? 'Todavía no hay clientes.' : 'No hay clientes con estos filtros.'}</p>
              {(search || selectedGroupFilter !== 'Todos' || selectedCoachFilter !== 'Todos' || stateFilter !== 'all') && (
                <button type="button" className="el__btn el__btn--ghost" onClick={handleClearFilters}>Quitar filtros</button>
              )}
            </div>
          ) : vista === 'lista' ? (
            <ClientTable clients={filteredClients} overview={overview} groupLabel={groupLabel} onOpen={openFromList} sort={sort} onSort={handleSort} />
          ) : (
            <ClientCards clients={filteredClients} overview={overview} groupNames={groupNames} onOpen={openFromList} onEdit={handleOpenEditModal} onDelete={handleDeleteClientClick} onChangeState={handleChangeState} />
          )}
        </>
      )}

      {stateChange && (
        <ClientStateDialog client={stateChange.client} state={stateChange.state} onClose={() => setStateChange(null)}
          onConfirm={({ cancelIds, reason }) => applyClientState({ ...stateChange, cancelIds, reason })} />
      )}

      {showGroups && <ClientGroupManager onClose={() => setShowGroups(false)} onChanged={loadData} />}

      {/* ══ MODAL ÚNICO: CREAR / EDITAR CLIENTE ═══════════════ */}
      {showModal && (
        <ClientFormModal form={form} setForm={setForm} formError={formError} setFormError={setFormError} editing={!!editingClient}
          groups={groups} subgroups={subgroups} onSubmit={handleSubmitClient} onClose={handleCloseModal} onImage={handleImageChange} />
      )}

      {/* ══ MODAL DE ELIMINACIÓN DEFINITIVA EXPLÍCITA ══════ */}
      {deletingClient && (
        <div className="el__modal-overlay" role="dialog" aria-modal="true" {...overlayCloseProps(() => setDeletingClient(null))}>
          <div className="el__modal" style={{ maxWidth: '580px' }} onClick={e => e.stopPropagation()}>
            <div className="el__modal-header" style={{ borderBottom: 'none', paddingBottom: '10px' }}>
              <h2 className="el__modal-title" style={{ color: 'var(--red-text)' }}>¿Eliminar definitivamente?</h2>
            </div>
            
            <div className="el__modal-body" style={{ padding: '0 24px 16px', fontSize: '0.8125rem', color: 'var(--gray-600)', lineHeight: '1.5' }}>
              <p>
                Estás a punto de borrar definitivamente la ficha de <strong>"{deletingClient.firstName} {deletingClient.lastName}"</strong>.
                Esta acción no se puede deshacer y borrará también sus notas privadas.
              </p>
              
              <div className="el__field">
                <label className="el__label" htmlFor="confirm-del-name">
                  Escribe el primer nombre del deportista (<strong>{deletingClient.firstName}</strong>) para confirmar:
                </label>
                <input
                  id="confirm-del-name"
                  type="text"
                  className="el__input"
                  placeholder="Escribe el nombre aquí..."
                  value={confirmDeleteName}
                  onChange={e => setConfirmDeleteName(e.target.value)}
                  autoFocus
                />
              </div>
            </div>

            <div className="el__modal-actions" style={{ padding: '0 24px 24px', borderTop: 'none' }}>
              <button className="el__btn el__btn--ghost" onClick={() => setDeletingClient(null)}>Cancelar</button>
              <button
                className="el__btn el__btn--primary"
                style={{ 
                  background: 'var(--red-text)', 
                  boxShadow: 'none',
                  opacity: confirmDeleteName.trim().toLowerCase() === deletingClient.firstName.trim().toLowerCase() ? 1 : 0.4,
                  pointerEvents: confirmDeleteName.trim().toLowerCase() === deletingClient.firstName.trim().toLowerCase() ? 'auto' : 'none'
                }}
                onClick={handleConfirmDelete}
              >
                Eliminar definitivamente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL DE GESTIÓN DE ENTIDADES UNIFICADO ═══════════ */}

    </section>
  );
}
