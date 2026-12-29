import React, { useEffect, useRef, useState } from 'react';
import { storage } from '../services/storage';
import { firestoreService } from '../services/firestoreService';
import ResultSummary from './ResultSummary';
import { coachFeedbackOf } from '../utils/workoutResult';
import { createFocusTrap } from '../utils/focusTrap';
import { getStatusColor, getStatusLabel } from './CalendarGrid';
import { formatDate } from '../utils/dateUtils';
import { overlayCloseProps } from '../utils/overlayClose';
import { toast } from '../utils/toast';
import { useAuth } from '../contexts/AuthProvider';
import { FileDown } from 'lucide-react';
import SessionBlocks from './ui/SessionBlocks';
import './AssignmentDetail.css';

export default function AssignmentDetailModal({
  event,
  onClose,
  onRescheduleClick,
  readOnly = false,
  personActions = [] // cambios solo a esta persona (usePersonSession)
}) {
  const modalRef = useRef(null);
  const { userProfile } = useAuth();
  const [pdfBusy, setPdfBusy] = useState(false);

  // PDF de la sesión asignada: con el deportista y la fecha rellenos.
  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    try {
      const assignment = await firestoreService.getDocument('workout_assignments', String(event.assignmentId));
      if (!assignment) throw new Error('No se encontró esta sesión.');
      const { downloadWorkoutAssignmentPdf } = await import('../utils/workoutPdf');
      await downloadWorkoutAssignmentPdf(assignment, { clientName: event.clientName, coachName: userProfile?.fullName });
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'No se pudo generar el PDF.');
    } finally {
      setPdfBusy(false);
    }
  };
  // Resultado de la sesión (RPE, RIR, comentario, molestia, revisión), si
  // el deportista ya la ha empezado o terminado.
  const [result, setResult] = useState(null);
  const [resultState, setResultState] = useState('idle'); // idle | loading | error

  useEffect(() => {
    if (!event) return;
    const wantsResult = (event.type === 'workout' && ['completed', 'in_progress'].includes(event.status))
      || (event.type === 'free_session' && event.resultId);
    if (!wantsResult) return;
    let cancelled = false;
    setResultState('loading');
    const load = event.type === 'free_session'
      ? firestoreService.getDocument('workout_results', String(event.resultId))
      : storage.getWorkoutResultByAssignmentId(event.assignmentId, event.clientId);
    load
      .then(r => { if (!cancelled) { setResult(r); setResultState('idle'); } })
      .catch(err => { console.error(err); if (!cancelled) setResultState('error'); });
    return () => { cancelled = true; };
  }, [event]);

  // Los ejercicios de la copia asignada, para verlos sin abrir nada más.
  const [planned, setPlanned] = useState(null);
  useEffect(() => {
    if (event?.type !== 'workout' || !event.assignmentId) return undefined;
    let off = false;
    firestoreService.getDocument('workout_assignments', String(event.assignmentId))
      .then(a => { if (!off) setPlanned(a?.plannedSnapshot?.blocks || null); })
      .catch(err => console.error(err));
    return () => { off = true; };
  }, [event]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (modalRef.current) {
      const trigger = document.activeElement;
      const cleanup = createFocusTrap(modalRef.current, trigger);
      return cleanup;
    }
  }, []);

  if (!event) return null;

  const isWorkout = event.type === 'workout';
  const isReprogrammable = isWorkout && !['completed', 'in_progress', 'cancelled'].includes(event.status);

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="ad-modal-title" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal" style={{ maxWidth: '540px' }} onClick={e => e.stopPropagation()} ref={modalRef}>
        <div className="el__modal-header">
          <h2 id="ad-modal-title" className="el__modal-title">{event.title}</h2>
          <button className="el__modal-close" onClick={onClose} aria-label="Cerrar modal">✕</button>
        </div>

        <div className="el__modal-body" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--gray-500)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 'bold' }}>
                Fecha
              </span>
              <div style={{ marginTop: '4px' }}>
                {formatDate(event.date)}
              </div>
            </div>

            {/* Los hitos de programa no tienen estado propio, así que ahí no se
                enseña el bloque en vez de una etiqueta vacía. */}
            {event.status && (
              <div>
                <span style={{ fontSize: '0.75rem', color: 'var(--gray-500)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 'bold' }}>
                  Estado
                </span>
                <div style={{ marginTop: '4px' }}>
<span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.875rem', fontWeight: 600, color: 'var(--gray-800)' }}>
                    <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: getStatusColor(event.status, event.type, event.date) }} />
                    {getStatusLabel(event.status, event.type, event.date)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {event.status === 'cancelled' && (
            <p style={{ fontSize: '0.875rem', color: 'var(--gray-600)' }}>
              Sesión cancelada{event.cancelReason ? ` · Motivo: ${event.cancelReason}` : ''}.
            </p>
          )}

          {event.clientName && (
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--gray-500)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 'bold' }}>
                Cliente / Asignado a
              </span>
              <div style={{ marginTop: '4px' }}>
                {event.clientName}
              </div>
            </div>
          )}

          {event.teamAssignmentId && (
            <p style={{ fontSize: '0.8125rem', color: 'var(--gray-600)' }}>{event.teamChanged ? 'De su equipo · cambiada solo para esta persona' : 'De su equipo'}</p>
          )}

          {personActions.length > 0 && (
            <div className="adm__person">
              {personActions.map(a => (
                <button key={a.key} type="button" className={`adm__link ${a.danger ? 'adm__link--danger' : ''}`} onClick={() => { onClose(); a.run(); }}>{a.label}</button>
              ))}
            </div>
          )}

          {resultState === 'loading' && (
            <p style={{ fontSize: '0.85rem', color: 'var(--gray-500)' }} role="status">Cargando lo que ha registrado el deportista…</p>
          )}
          {resultState === 'error' && (
            <p style={{ fontSize: '0.85rem', color: 'var(--red)' }} role="alert">No se pudo cargar el resultado de la sesión.</p>
          )}
          {result && (
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--gray-500)', textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 'bold' }}>
                {result.status === 'draft' ? 'En curso (borrador)' : 'Lo que ha registrado'}
              </span>
              <div style={{ marginTop: '6px' }}>
                <ResultSummary result={result} />
              </div>
              {coachFeedbackOf(result) && (
                <p style={{ marginTop: '8px', fontSize: '0.85rem', color: 'var(--gray-700)' }}>
                  <strong>Feedback del entrenador:</strong> {coachFeedbackOf(result)}
                </p>
              )}
            </div>
          )}

          {planned?.length > 0 && <div><SessionBlocks blocks={planned} /></div>}

          {event.type === 'free_session' && (
            <div style={{ background: 'var(--gray-50)', padding: '12px', borderRadius: '8px', fontSize: '0.85rem', color: 'var(--gray-600)' }}>
              Esta es una sesión libre iniciada por el cliente. No es reprogramable.
            </div>
          )}
          
          {event.type === 'program_start' && (
            <div style={{ background: 'var(--gray-50)', padding: '12px', borderRadius: '8px', fontSize: '0.85rem', color: 'var(--gray-600)' }}>
              Hito de inicio de programa.
            </div>
          )}

          {event.type === 'program_end' && (
            <div style={{ background: 'var(--gray-50)', padding: '12px', borderRadius: '8px', fontSize: '0.85rem', color: 'var(--gray-600)' }}>
              Hito de fin de programa.
            </div>
          )}
        </div>

        <div className="el__modal-footer" style={{ padding: '16px 20px', borderTop: '1px solid var(--gray-200)', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          {isWorkout && event.assignmentId && (
            <button type="button" className="el__btn el__btn--ghost" onClick={handleDownloadPdf} disabled={pdfBusy} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginRight: 'auto' }}>
              <FileDown size={15} strokeWidth={2} aria-hidden="true" />
              {pdfBusy ? 'Generando…' : 'Descargar PDF'}
            </button>
          )}
          <button className="el__btn el__btn--ghost" onClick={onClose}>
            Cerrar
          </button>
          {!readOnly && isReprogrammable && (
            <button 
              className="el__btn el__btn--primary" 
              onClick={() => {
                onClose();
                if (onRescheduleClick) onRescheduleClick(event);
              }}
            >
              Reprogramar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
