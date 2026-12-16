import { useState, useEffect, useMemo, useRef } from 'react';
import { storage } from '../services/storage';
import { toast } from '../utils/toast';
import { firestoreService } from '../services/firestoreService';
import { formatDate, formatDateTime } from '../utils/dateUtils';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Tags, Plus, ArrowLeft, Pencil, Trash2, Search, X, ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react';
import PageHeader from './ui/PageHeader';
import { catalogPath } from '../utils/catalogLinks';
import AssessmentTab from './AssessmentTab';
import ClientPrograms from './ClientPrograms';
import ClientMarks from './ClientMarks';
import ClientTracking from './ClientTracking';
import ClientLoads from './ClientLoads';
import TeamLoads from './TeamLoads';
import SegmentedControl from './ui/SegmentedControl';
import FilterSelect from './ui/FilterSelect';
import { ClientCards, ClientTable, fullName } from './ClientListViews';
import { buildClientsOverview } from '../utils/clientsOverview';
import { useStoredState } from '../hooks/useStoredState';
import { toDateKey } from '../utils/dateUtils';
import { ClientCalendarTab } from './ClientCalendarTab';
import { buildCoachColorMap, SIN_ENTRENADOR_COLOR } from './CalendarGrid';
import { useAuth } from '../contexts/AuthProvider';
import GroupPicker from './GroupPicker';
import { loadGroupCatalog, getClientGroupIds, getClientSubgroupIds, clientInGroup, buildGroupOptions, groupDisplayName } from '../utils/clientGroups';
import './ClientManager.css';
import { overlayCloseProps } from '../utils/overlayClose';
import { createInvite } from '../services/invitations';
import { sessionService } from '../services/session';
import { buildInviteLink } from '../utils/invite';
import ResultSummary from './ResultSummary';
import { coachFeedbackOf, isReviewed } from '../utils/workoutResult';

/* ─── Helpers ─────────────────────────────────────────────── */

function stripAccents(str) {
  if (!str) return '';
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function calculateAge(birthDateString) {
  if (!birthDateString) return '';
  const today = new Date();
  const birthDate = new Date(birthDateString);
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
  neighbors = null,
  onNavigate
}) {
  const { userProfile } = useAuth();
  const isOwner = userProfile?.role === 'owner';

  const [client, setClient] = useState(null);
  const [coaches, setCoaches] = useState([]);
  const [linkedAccount, setLinkedAccount] = useState(null);
  // Enlace de invitación para que el deportista cree su cuenta (createInvite).
  const [inviteLink, setInviteLink] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteCopied, setInviteCopied] = useState(false);
  const [savingCoach, setSavingCoach] = useState(false);
  const [coachError, setCoachError] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef(null);
  useEffect(() => {
    if (!moreOpen) return undefined;
    const close = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !moreRef.current?.contains(e.target)) setMoreOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [moreOpen]);
  // ?pestana=marcas abre la ficha directamente en Marcas (enlace de la vista previa de ciclos).
  const [activeTab, setActiveTab] = useState(() => ({ marcas: 'marks', seguimiento: 'tracking', cargas: 'loads', valoraciones: 'assessments' }[new URLSearchParams(window.location.hash.split('?')[1] || '').get('pestana')] || 'info'));
  const [notes, setNotes] = useState([]);
  const [newNoteText, setNewNoteText] = useState('');
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editNoteText, setEditNoteText] = useState('');

  // Workouts data
  const [workouts, setWorkouts] = useState([]);
  const [results, setResults] = useState([]);
  const [editingFeedbackId, setEditingFeedbackId] = useState(null);
  const [feedbackText, setFeedbackText] = useState('');

  // Cargar cliente y notas privadas
  useEffect(() => {
    async function loadClientData() {
      const c = await storage.getClientById(clientId);
      if (c) {
        setClient(c);
        const n = await storage.getPrivateNotes(clientId);
        setNotes(n.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
        
        // Cargar assignments y resultados para el tab workouts
        const assigns = await storage.getWorkoutAssignments(clientId);
        const res = await storage.getWorkoutResults(clientId);
        setWorkouts(assigns);
        setResults(res);
      }
    }
    loadClientData();
    // reloadKey cambia al guardar la ficha desde "Editar perfil": así la vista
    // de detalle se actualiza en vez de seguir enseñando los datos de antes.
  }, [clientId, reloadKey]);

  // Listado de entrenadores para el selector de asignación. Solo el owner
  // puede listar /users, así que para el resto de roles queda vacío.
  useEffect(() => {
    if (!isOwner) return;
    storage.getCoaches().then(setCoaches).catch(err => {
      console.error('Error cargando entrenadores', err);
    });
  }, [isOwner]);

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

  async function handleAssignCoach(coachId) {
    setCoachError('');
    setSavingCoach(true);
    try {
      await storage.assignClientToCoach(clientId, coachId || null);
      toast.success('Entrenador asignado');
      setClient(prev => prev ? { ...prev, coachId: coachId || null } : prev);
    } catch (err) {
      setCoachError(err.message);
    } finally {
      setSavingCoach(false);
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

  // Sin grupos => se oculta la fila en vez de mostrar "Sin grupo".
  const groupNames = [...getClientGroupIds(client), ...getClientSubgroupIds(client)]
    .map(id => groupDisplayName(id, groups, subgroups))
    .filter(Boolean);

  const datosDeportivos = [
    ['Grupos', groupNames.join(', ')]
  ].filter(([, valor]) => !!valor);

  const age = calculateAge(client.birthDate);
  const genderLabel = client.gender === 'male' ? 'Masculino' : client.gender === 'female' ? 'Femenino' : client.gender ? 'Otro' : '';
  // El entrenador que no es owner solo ve sus propias fichas: el nombre es el suyo.
  const coachLabel = client.coachId && (userProfile?.uid === client.coachId || userProfile?.id === client.coachId)
    ? (userProfile?.fullName || userProfile?.email || 'Tú')
    : 'Sin asignar';

  // --- CRUD Notas Privadas ---
  async function handleAddNote(e) {
    e.preventDefault();
    if (!newNoteText.trim()) return;

    const newNote = {
      clientId: client.id,
      text: newNoteText.trim()
    };

    const saved = await storage.savePrivateNote(newNote);
    toast.success('Nota guardada');
    setNotes(prev => [saved, ...prev]);
    setNewNoteText('');
  }

  async function handleSaveEditNote(noteId) {
    if (!editNoteText.trim()) return;
    const note = notes.find(n => n.id === noteId);
    if (!note) return;

    const updated = {
      ...note,
      text: editNoteText.trim()
    };

    const saved = await storage.savePrivateNote(updated);
    toast.success('Nota actualizada');
    setNotes(prev => prev.map(n => n.id === noteId ? saved : n));
    setEditingNoteId(null);
    setEditNoteText('');
  }

  async function handleDeleteNote(noteId) {
    if (!window.confirm("¿Seguro que deseas eliminar esta nota privada de la ficha?")) return;
    await storage.deletePrivateNote(noteId);
    toast.success('Nota eliminada');
    setNotes(prev => prev.filter(n => n.id !== noteId));
  }

  return (
    <div className="cm__detail">
      {/* Cabecera de Ficha: nombre con flechas, una línea de datos y, a la
          derecha, Volver, Editar perfil y el menú "…" (Eliminar). */}
      <PageHeader
        className="cm__ficha-head"
        title={
          <span className="cm__ficha-title">
            {neighbors && (
              <button type="button" className="cm__ficha-arrow" onClick={() => neighbors.prev && onNavigate(neighbors.prev)} disabled={!neighbors.prev} aria-label="Cliente anterior" title="Cliente anterior">
                <ChevronLeft size={18} strokeWidth={2.25} aria-hidden="true" />
              </button>
            )}
            <span>{client.firstName} {client.lastName}</span>
            {neighbors && (
              <button type="button" className="cm__ficha-arrow" onClick={() => neighbors.next && onNavigate(neighbors.next)} disabled={!neighbors.next} aria-label="Cliente siguiente" title="Cliente siguiente">
                <ChevronRight size={18} strokeWidth={2.25} aria-hidden="true" />
              </button>
            )}
          </span>
        }
        subtitle={
          <span className="cm__idline">
            {age !== '' && <span>{age} años</span>}
            {client.height ? <span>{client.height} cm</span> : null}
            {client.weight ? <span>{client.weight} kg</span> : null}
            {client.gender && <span>{genderLabel}</span>}
            {groupNames.map(n => <span key={n} className="cm__idchip">{n}</span>)}
            <span className="cm__idcoach">
              Entrenador:{' '}
              {isOwner ? (
                <select
                  className="cm__coach-mini"
                  aria-label="Entrenador asignado"
                  value={client.coachId || ''}
                  onChange={e => handleAssignCoach(e.target.value)}
                  disabled={savingCoach}
                >
                  <option value="">Sin asignar</option>
                  {coaches.map(c => (
                    <option key={c.uid || c.id} value={c.uid || c.id}>
                      {c.fullName || c.email}{c.role === 'owner' ? ' (owner)' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <strong>{coachLabel}</strong>
              )}
              {savingCoach && <em> guardando…</em>}
              {coachError && <span className="cm__coach-assign-error"> {coachError}</span>}
            </span>
          </span>
        }
        leading={client.image ? (
          <img src={client.image} alt="" className="ph__avatar" />
        ) : (
          <span className="ph__avatar" aria-hidden="true">{(client.firstName || '?')[0]}</span>
        )}
        actions={
          <>
            <button type="button" className="ph__btn ph__btn--ghost" onClick={onClose}>
              <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
              Volver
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
      {/* Tabs */}
      <div className="cm__detail-tabs">
        <button className={`cm__detail-tab-btn ${activeTab === 'info' ? 'cm__detail-tab-btn--active' : ''}`} onClick={() => setActiveTab('info')}>
          Información
        </button>
        <button className={`cm__detail-tab-btn ${activeTab === 'assessments' ? 'cm__detail-tab-btn--active' : ''}`} onClick={() => setActiveTab('assessments')}>
          Valoraciones
        </button>
        <button className={`cm__detail-tab-btn ${activeTab === 'marks' ? 'cm__detail-tab-btn--active' : ''}`} onClick={() => setActiveTab('marks')}>
          Marcas
        </button>
        <button className={`cm__detail-tab-btn ${activeTab === 'tracking' ? 'cm__detail-tab-btn--active' : ''}`} onClick={() => setActiveTab('tracking')}>
          Seguimiento
        </button>
        <button className={`cm__detail-tab-btn ${activeTab === 'loads' ? 'cm__detail-tab-btn--active' : ''}`} onClick={() => setActiveTab('loads')}>
          Cargas
        </button>
        <button className={`cm__detail-tab-btn ${activeTab === 'workouts' ? 'cm__detail-tab-btn--active' : ''}`} onClick={() => setActiveTab('workouts')}>
          Historial Entrenamientos
        </button>
        <button className={`cm__detail-tab-btn ${activeTab === 'programs' ? 'cm__detail-tab-btn--active' : ''}`} onClick={() => setActiveTab('programs')}>
          Programas
        </button>
        <button className={`cm__detail-tab-btn ${activeTab === 'calendar' ? 'cm__detail-tab-btn--active' : ''}`} onClick={() => setActiveTab('calendar')}>
          Calendario
        </button>
        <button className={`cm__detail-tab-btn ${activeTab === 'notes' ? 'cm__detail-tab-btn--active' : ''}`} onClick={() => setActiveTab('notes')}>
          Notas Privadas ({notes.length})
        </button>
      </div>

      {/* Tab Contents */}
      <div className="cm__detail-tab-content">
        {activeTab === 'info' && (
          <div className="cm__info-grid">
            <div className="cm__info-card">
              <h3 className="cm__info-card-title">Datos Personales</h3>
              <div className="cm__info-list">
                <div className="cm__info-item">
                  <span className="cm__info-item-label">Fecha de Nacimiento:</span>
                  <span className="cm__info-item-value">{client.birthDate || 'No declarada'}</span>
                </div>
                <div className="cm__info-item">
                  <span className="cm__info-item-label">Edad calculada:</span>
                  <span className="cm__info-item-value">{age ? `${age} años` : 'N/A'}</span>
                </div>
                <div className="cm__info-item">
                  <span className="cm__info-item-label">Sexo:</span>
                  <span className="cm__info-item-value" style={{ textTransform: 'capitalize' }}>
                    {client.gender === 'male' ? 'Masculino' : client.gender === 'female' ? 'Femenino' : 'Otro'}
                  </span>
                </div>
                <div className="cm__info-item">
                  <span className="cm__info-item-label">Teléfono:</span>
                  <span className="cm__info-item-value">{client.phone || 'N/A'}</span>
                </div>
                <div className="cm__info-item">
                  <span className="cm__info-item-label">Email:</span>
                  <span className="cm__info-item-value">{client.email || 'N/A'}</span>
                </div>
                <div className="cm__info-item">
                  <span className="cm__info-item-label">Cuenta de acceso:</span>
                  <span className="cm__info-item-value">
                    {client.linkedUserId
                      ? (linkedAccount
                          ? <span className="cm__linked-account">✅ {linkedAccount.email}</span>
                          : 'Vinculada')
                      : <span className="cm__linked-none">Sin vincular</span>}
                  </span>
                </div>
                {!client.linkedUserId && (
                  <div className="cm__invite">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleCreateInvite}
                      disabled={inviteLoading}
                    >
                      {inviteLoading ? 'Generando…' : (inviteLink ? 'Generar un enlace nuevo' : 'Generar enlace de invitación')}
                    </button>
                    {inviteLink && (
                      <>
                        <div className="cm__invite-row">
                          <input
                            className="cm__invite-input"
                            type="text"
                            readOnly
                            value={inviteLink}
                            aria-label="Enlace de invitación"
                            onFocus={e => e.target.select()}
                          />
                          <button type="button" className="btn btn-primary btn-sm" onClick={handleCopyInvite}>
                            {inviteCopied ? 'Copiado' : 'Copiar'}
                          </button>
                        </div>
                        <span className="cm__invite-hint" role="status">
                          Envíaselo al deportista. Caduca en 7 días; generar uno nuevo anula el anterior.
                        </span>
                      </>
                    )}
                    {inviteError && <span className="cm__invite-error" role="alert">{inviteError}</span>}
                  </div>
                )}
                <div className="cm__info-item" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
                  <span className="cm__info-item-label">Observaciones Generales:</span>
                  <span className="cm__info-item-value" style={{ textAlign: 'left', fontWeight: 'normal', color: 'var(--gray-600)', marginTop: '4px' }}>
                    {client.generalNotes || 'Sin observaciones.'}
                  </span>
                </div>
              </div>
            </div>

            <div className="cm__info-card">
              <h3 className="cm__info-card-title">Ficha Deportiva</h3>
              <div className="cm__info-list">
                {datosDeportivos.map(([etiqueta, valor]) => (
                  <div className="cm__info-item" key={etiqueta}>
                    <span className="cm__info-item-label">{etiqueta}:</span>
                    <span className="cm__info-item-value">{valor}</span>
                  </div>
                ))}
                <div className="cm__info-item">
                  <span className="cm__info-item-label">Altura:</span>
                  <span className="cm__info-item-value">{client.height ? `${client.height} cm` : 'N/A'}</span>
                </div>
                <div className="cm__info-item">
                  <span className="cm__info-item-label">Peso Corporal:</span>
                  <span className="cm__info-item-value">{client.weight ? `${client.weight} kg` : 'N/A'}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'assessments' && (
          <AssessmentTab clientId={client.id} />
        )}

        {activeTab === 'marks' && (
          <ClientMarks clientId={client.id} />
        )}

        {activeTab === 'tracking' && (
          <ClientTracking clientId={client.id} />
        )}

        {activeTab === 'loads' && (
          <ClientLoads clientId={client.id} />
        )}

        {activeTab === 'workouts' && (
          <div className="cm__workouts-list" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {results.filter(r => r.status === 'completed' || r.status === 'submitted').sort((a, b) => new Date(b.performedAt || b.createdAt) - new Date(a.performedAt || a.createdAt)).map(res => {
              const assign = workouts.find(w => w.id === res.workoutAssignmentId);
              const isFree = !assign;
              
              return (
                <div key={res.id} className="el__card" style={{ padding: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <div>
                      <h4 style={{ margin: 0, fontSize: '1rem' }}>
                        {isFree ? `🌟 ${res.freeSessionTitle || 'Sesión Libre'} (${res.freeSessionActivityType})` : (assign?.plannedSnapshot?.name || 'Sesión Programada')}
                      </h4>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        📅 Completado el {formatDate(res.performedAt || res.createdAt)}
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
        )}

        {activeTab === 'programs' && (
          <div className="cm__detail-section">
            <ClientPrograms client={client} />
          </div>
        )}

        {activeTab === 'calendar' && (
          <div className="cm__detail-section">
            <ClientCalendarTab clientId={client.id} />
          </div>
        )}

        {/* Notas Privadas */}
        {activeTab === 'notes' && (
          <div>
            <div className="cm__notes-timeline">
              {notes.length === 0 ? (
                <p style={{ color: 'var(--gray-400)', fontSize: '0.875rem', textAlign: 'center', padding: '24px 0' }}>
                  No hay anotaciones privadas guardadas para este cliente.
                </p>
              ) : (
                notes.map(note => (
                  <div key={note.id} className="cm__note-card">
                    <div className="cm__note-header">
                      <span className="cm__note-date">
                        Creado: {formatDateTime(note.createdAt)}
                        {note.updatedAt !== note.createdAt && ` (Modificado: ${formatDateTime(note.updatedAt)})`}
                      </span>
                      <div className="cm__note-actions">
                        <button
                          className="el__cat-action-btn el__cat-action-btn--cancel"
                          style={{ width: '24px', height: '24px', borderWidth: '1px' }}
                          title="Editar nota"
                          onClick={() => {
                            setEditingNoteId(note.id);
                            setEditNoteText(note.text);
                          }}
                        >
                          ✎
                        </button>
                        <button
                          className="el__cat-action-btn el__cat-action-btn--cancel"
                          style={{ width: '24px', height: '24px', borderColor: '#fcc', color: '#e53e3e' }}
                          title="Eliminar nota"
                          onClick={() => handleDeleteNote(note.id)}
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {editingNoteId === note.id ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
                        <textarea
                          className="el__input el__input--textarea"
                          value={editNoteText}
                          onChange={e => setEditNoteText(e.target.value)}
                        />
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                          <button className="el__btn el__btn--ghost" style={{ padding: '4px 10px', fontSize: '0.75rem' }} onClick={() => setEditingNoteId(null)}>
                            Cancelar
                          </button>
                          <button className="el__btn el__btn--primary" style={{ padding: '4px 10px', fontSize: '0.75rem' }} onClick={() => handleSaveEditNote(note.id)}>
                            Guardar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="cm__note-text">{note.text}</p>
                    )}
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleAddNote} className="cm__note-form">
              <h4 style={{ fontSize: '0.8125rem', fontWeight: '700', color: 'var(--gray-800)' }}>Nueva anotación (Solo visible para ti)</h4>
              <textarea
                className="el__input el__input--textarea"
                placeholder="Escribe comentarios de rendimiento, historial médico o apuntes sobre cargas de entrenamiento..."
                value={newNoteText}
                onChange={e => setNewNoteText(e.target.value)}
                required
              />
              <button type="submit" className="el__btn el__btn--primary" style={{ alignSelf: 'flex-end' }}>
                Añadir Nota
              </button>
            </form>
          </div>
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
  const [search, setSearch] = useState('');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState('Todos');
  const [selectedCoachFilter, setSelectedCoachFilter] = useState('Todos');
  // Vista elegida (tarjetas o lista): se recuerda en este navegador. "Cargas"
  // es una tercera pantalla que no se recuerda.
  const [vista, setVista] = useStoredState('julit.clientes.vista', 'tarjetas');
  const [showLoads, setShowLoads] = useState(false);
  const [sort, setSort] = useState({ key: 'name', dir: 'asc' });
  const [overview, setOverview] = useState(null);

  /* Ficha abierta: va en la URL (/coach/clients?cliente=<id>) para que otras
     pantallas (Hoy) puedan abrir una ficha concreta y "atrás" la cierre. */
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedClientId = searchParams.get('cliente');
  const setSelectedClientId = (id) => {
    setSearchParams(id ? { cliente: String(id) } : {});
    if (!id) setNavList(null);
  };
  // Orden de la lista desde la que se abrió la ficha (para las flechas ‹ ›).
  // Con un enlace directo no hay lista y no hay flechas.
  const [navList, setNavList] = useState(null);
  const openFromList = (id) => {
    setNavList(filteredClients.map(c => String(c.id)));
    setSelectedClientId(id);
  };
  const goToClient = (id) => setSearchParams(prev => {
    const next = new URLSearchParams(prev);
    next.set('cliente', String(id));
    return next;
  });

  /* Modales */
  const [showModal, setShowModal] = useState(false);
  const navigate = useNavigate();
  const [editingClient, setEditingClient] = useState(null);
  const [deletingClient, setDeletingClient] = useState(null);
  const [confirmDeleteName, setConfirmDeleteName] = useState('');

  /* Formulario deportista */
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    birthDate: '',
    gender: 'male',
    phone: '',
    email: '',
    height: '',
    weight: '',
    groupIds: [],
    subgroupIds: [],
    image: '',
    generalNotes: ''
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

  // Color estable por entrenador, el mismo que usa el calendario
  const coachColors = useMemo(
    () => buildCoachColorMap(coaches.map(c => c.uid || c.id)),
    [coaches]
  );

  const coachName = (coachId) => {
    if (!coachId) return null;
    const c = coaches.find(x => String(x.uid || x.id) === String(coachId));
    return c ? (c.fullName || c.email) : 'Entrenador';
  };

  // Limpiar filtros
  const handleClearFilters = () => {
    setSearch('');
    setSelectedGroupFilter('Todos');
    setSelectedCoachFilter('Todos');
  };

  const groupLabel = (c) => [...getClientGroupIds(c), ...getClientSubgroupIds(c)]
    .map(id => groupDisplayName(id, groups, subgroups))
    .filter(Boolean)
    .join(', ');

  const handleSort = (key) => setSort(prev => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));

  // Opciones del filtro de grupo, cada una con su número de clientes
  const groupFilterOptions = useMemo(() => {
    const count = (id) => clients.filter(c => clientInGroup(c, id, subgroups)).length;
    const opts = buildGroupOptions(groups, subgroups).map(o => ({
      value: o.id,
      label: o.isSubgroup ? `↳ ${o.name}` : o.name,
      count: count(o.id),
    }));
    const none = clients.filter(c => getClientGroupIds(c).length === 0 && getClientSubgroupIds(c).length === 0).length;
    return [...opts, { value: 'none', label: 'Sin grupo', count: none }];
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
      if (sort.key === 'next') {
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
  }, [clients, search, selectedGroupFilter, selectedCoachFilter, sort, overview, groups, subgroups]);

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
      height: form.height ? Number(form.height) : null,
      weight: form.weight ? Number(form.weight) : null,
      groupIds: form.groupIds,
      subgroupIds: form.subgroupIds,
      // El antiguo campo de un solo grupo queda sustituido por groupIds
      groupId: null,
      image: form.image,
      generalNotes: form.generalNotes.trim()
    };

    if (editingClient) {
      clientData.id = editingClient.id;
      clientData.createdAt = editingClient.createdAt;
    }

    try {
      const saved = await storage.saveClient(clientData);
      toast.success('Ficha guardada');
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
      gender: 'male',
      phone: '',
      email: '',
      height: '',
      weight: '',
      groupIds: [],
      subgroupIds: [],
      image: '',
      generalNotes: ''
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
      gender: c.gender || 'male',
      phone: c.phone || '',
      email: c.email || '',
      height: c.height || '',
      weight: c.weight || '',
      groupIds: getClientGroupIds(c),
      subgroupIds: getClientSubgroupIds(c),
      image: c.image || '',
      generalNotes: c.generalNotes || ''
    });
    setFormError('');
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingClient(null);
    setFormError('');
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
      setSelectedClientId(null);
    }
    setDeletingClient(null);
  };

  return (
    <section className="cm" aria-label="Gestor de Clientes">
      
      {selectedClientId ? (
        <ClientDetail
          clientId={selectedClientId}
          onClose={() => setSelectedClientId(null)}
          onEdit={handleOpenEditModal}
          onDelete={handleDeleteClientClick}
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
            subtitle="Gestiona y revisa los datos de tus deportistas y grupos de entrenamiento."
            actions={
              <>
                <button type="button" className="ph__btn ph__btn--ghost" onClick={() => navigate(catalogPath('grupos'))} title="Gestionar grupos y subgrupos en Ajustes → Catálogos">
                  <Tags size={16} strokeWidth={2} aria-hidden="true" />
                  Grupos
                </button>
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

            <FilterSelect
              className="cm__filter"
              placeholder="Grupo"
              searchPlaceholder="Buscar grupo…"
              ariaLabel="Filtrar por grupo"
              value={selectedGroupFilter === 'Todos' ? null : selectedGroupFilter}
              options={groupFilterOptions}
              onChange={v => setSelectedGroupFilter(v || 'Todos')}
              renderOption={o => (
                <>
                  <span className="fsel__option-label">{o.label}</span>
                  <span className="cm__opt-count">{o.count}</span>
                </>
              )}
            />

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

            <SegmentedControl
              ariaLabel="Vista de clientes"
              options={[{ value: 'tarjetas', label: 'Tarjetas' }, { value: 'lista', label: 'Lista' }, { value: 'cargas', label: 'Cargas' }]}
              value={showLoads ? 'cargas' : vista}
              onChange={v => { if (v === 'cargas') { setShowLoads(true); } else { setShowLoads(false); setVista(v); } }}
            />
          </div>

          {showLoads && filteredClients.length > 0 ? (
            <TeamLoads clients={filteredClients} onOpen={(id) => setSearchParams({ cliente: String(id), pestana: 'cargas' })} />
          ) : filteredClients.length === 0 ? (
            <div className="cm__empty">
              <p>{clients.length === 0 ? 'Todavía no hay clientes.' : 'No hay clientes con estos filtros.'}</p>
              {(search || selectedGroupFilter !== 'Todos' || selectedCoachFilter !== 'Todos') && (
                <button type="button" className="el__btn el__btn--ghost" onClick={handleClearFilters}>Quitar filtros</button>
              )}
            </div>
          ) : vista === 'lista' ? (
            <ClientTable clients={filteredClients} overview={overview} groupLabel={groupLabel} onOpen={openFromList} sort={sort} onSort={handleSort} />
          ) : (
            <ClientCards clients={filteredClients} overview={overview} groupLabel={groupLabel} onOpen={openFromList} />
          )}
        </>
      )}

      {/* ══ MODAL ÚNICO: CREAR / EDITAR CLIENTE ═══════════════ */}
      {showModal && (
        <div className="el__modal-overlay" role="dialog" aria-modal="true" {...overlayCloseProps(() => handleCloseModal())}>
          <div className="el__modal" style={{ maxWidth: '820px' }} onClick={e => e.stopPropagation()}>
            <div className="el__modal-header">
              <h2 className="el__modal-title">{editingClient ? 'Editar Perfil del Cliente' : 'Registrar Nuevo Cliente'}</h2>
              <button className="el__modal-close" onClick={handleCloseModal} aria-label="Cerrar modal">
                ✕
              </button>
            </div>

            <form className="el__modal-form" onSubmit={handleSubmitClient} noValidate>
              
              {/* Nombre y Apellidos */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="el__field">
                  <label htmlFor="form-firstname" className="el__label">Nombre *</label>
                  <input
                    id="form-firstname"
                    type="text"
                    className={`el__input ${formError ? 'el__input--error' : ''}`}
                    placeholder="ej. Aitor"
                    value={form.firstName}
                    onChange={e => { setForm(f => ({ ...f, firstName: e.target.value })); setFormError(''); }}
                    required
                    autoFocus
                  />
                </div>
                <div className="el__field">
                  <label htmlFor="form-lastname" className="el__label">Apellidos *</label>
                  <input
                    id="form-lastname"
                    type="text"
                    className={`el__input ${formError ? 'el__input--error' : ''}`}
                    placeholder="ej. García"
                    value={form.lastName}
                    onChange={e => { setForm(f => ({ ...f, lastName: e.target.value })); setFormError(''); }}
                    required
                  />
                </div>
              </div>
              {formError && <p className="el__field-error">{formError}</p>}

              {/* Fecha Nacimiento y Sexo */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="el__field">
                  <label htmlFor="form-birthdate" className="el__label">Fecha de Nacimiento</label>
                  <input
                    id="form-birthdate"
                    type="date"
                    className="el__input"
                    value={form.birthDate}
                    onChange={e => setForm(f => ({ ...f, birthDate: e.target.value }))}
                  />
                </div>
                <div className="el__field">
                  <label htmlFor="form-gender" className="el__label">Sexo</label>
                  <select
                    id="form-gender"
                    className="el__input el__input--select"
                    value={form.gender}
                    onChange={e => setForm(f => ({ ...f, gender: e.target.value }))}
                  >
                    <option value="male">Masculino</option>
                    <option value="female">Femenino</option>
                    <option value="other">Otro</option>
                  </select>
                </div>
              </div>

              {/* Teléfono y Email */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.8fr', gap: '12px' }}>
                <div className="el__field">
                  <label htmlFor="form-phone" className="el__label">Teléfono</label>
                  <input
                    id="form-phone"
                    type="tel"
                    className="el__input"
                    placeholder="600112233"
                    value={form.phone}
                    onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                  />
                </div>
                <div className="el__field">
                  <label htmlFor="form-email" className="el__label">Correo Electrónico</label>
                  <input
                    id="form-email"
                    type="email"
                    className="el__input"
                    placeholder="ejemplo@correo.com"
                    value={form.email}
                    onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                  />
                </div>
              </div>

              {/* Altura y Peso */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="el__field">
                  <label htmlFor="form-height" className="el__label">Altura (cm)</label>
                  <input
                    id="form-height"
                    type="number"
                    className="el__input"
                    placeholder="180"
                    value={form.height}
                    onChange={e => setForm(f => ({ ...f, height: e.target.value }))}
                  />
                </div>
                <div className="el__field">
                  <label htmlFor="form-weight" className="el__label">Peso Corporal (kg)</label>
                  <input
                    id="form-weight"
                    type="number"
                    className="el__input"
                    placeholder="75"
                    step="0.1"
                    value={form.weight}
                    onChange={e => setForm(f => ({ ...f, weight: e.target.value }))}
                  />
                </div>
              </div>

              {/* Grupos y subgrupos: puede estar en varios a la vez */}
              <div className="el__field">
                <label className="el__label">Grupos y subgrupos</label>
                <GroupPicker
                  groups={groups}
                  subgroups={subgroups}
                  value={{ groupIds: form.groupIds, subgroupIds: form.subgroupIds }}
                  onChange={v => setForm(f => ({ ...f, groupIds: v.groupIds, subgroupIds: v.subgroupIds }))}
                />
              </div>

              {/* Observaciones generales */}
              <div className="el__field">
                <label htmlFor="form-notes" className="el__label">Observaciones Generales</label>
                <textarea
                  id="form-notes"
                  className="el__input el__input--textarea"
                  placeholder="Observaciones de salud, lesiones o aptitudes generales..."
                  rows="3"
                  value={form.generalNotes}
                  onChange={e => setForm(f => ({ ...f, generalNotes: e.target.value }))}
                />
              </div>

              {/* Foto de Perfil */}
              <div className="el__field">
                <label htmlFor="form-photo" className="el__label">Foto de Perfil</label>
                <input
                  id="form-photo"
                  type="file"
                  accept="image/*"
                  className="el__input el__input--file"
                  onChange={handleImageChange}
                />
                {form.image && (
                  <div className="el__img-preview-wrap">
                    <img src={form.image} className="el__img-preview" alt="Vista previa de perfil" />
                    <button
                      type="button"
                      className="el__img-preview-remove"
                      onClick={() => setForm(f => ({ ...f, image: '' }))}
                    >
                      Eliminar foto
                    </button>
                  </div>
                )}
              </div>

              <div className="el__modal-actions">
                <button type="button" className="el__btn el__btn--ghost" onClick={handleCloseModal}>
                  Cancelar
                </button>
                <button type="submit" className="el__btn el__btn--primary">
                  {editingClient ? 'Guardar Cambios' : 'Registrar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══ MODAL DE ELIMINACIÓN DEFINITIVA EXPLÍCITA ══════ */}
      {deletingClient && (
        <div className="el__modal-overlay" role="dialog" aria-modal="true" {...overlayCloseProps(() => setDeletingClient(null))}>
          <div className="el__modal" style={{ maxWidth: '580px' }} onClick={e => e.stopPropagation()}>
            <div className="el__modal-header" style={{ borderBottom: 'none', paddingBottom: '10px' }}>
              <h2 className="el__modal-title" style={{ color: '#e53e3e' }}>¿Eliminar definitivamente?</h2>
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
                  background: '#e53e3e', 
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
