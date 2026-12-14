import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { storage } from '../../services/storage';
import { toast } from '../../utils/toast';
import { formatDayKey } from '../../utils/dateUtils';
import { occurrenceAt, occurrenceLabel } from '../../utils/cycles';
import { overlayCloseProps } from '../../utils/overlayClose';
import { createFocusTrap } from '../../utils/focusTrap';

const clientName = (c) => (c ? `${c.firstName || ''} ${c.lastName || ''}`.trim() : 'Cliente');

/* Aviso al guardar un ciclo que ya se ha asignado. Las sesiones asignadas
   quedan congeladas: el cambio solo afecta a futuras asignaciones. Con
   "Actualizar sesiones aún no hechas" se rehace el contenido de las
   pendientes o perdidas (lista de a quién afecta y confirmación antes);
   las hechas, en curso o canceladas no se tocan nunca. */
export default function CycleSyncModal({ cycle, assignments, clients, onClose }) {
  const [step, setStep] = useState('notice'); // notice | confirm
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);

  useEffect(() => (ref.current ? createFocusTrap(ref.current) : undefined), [step]);

  const clientById = useMemo(() => new Map(clients.map(c => [String(c.id), c])), [clients]);
  // Solo las que aún no se han empezado y cuyo bloque sigue existiendo en el ciclo.
  const affected = useMemo(() => assignments
    .filter(a => ['pending', 'missed', undefined, null].includes(a.status))
    .map(a => {
      const block = (a.plannedSnapshot?.blocks || []).find(b => b.cycleRef?.cycleId === cycle.id);
      const occ = block ? occurrenceAt(cycle, block.cycleRef.occurrence) : null;
      return occ ? { a, label: occurrenceLabel(occ.week, occ.session) } : null;
    })
    .filter(Boolean)
    .sort((x, y) => String(x.a.scheduledAt || '').localeCompare(String(y.a.scheduledAt || ''))),
  [assignments, cycle]);
  const frozen = assignments.length - affected.length;

  const run = async () => {
    setBusy(true);
    try {
      const { updated } = await storage.refreshCycleAssignments(cycle, affected.map(x => x.a));
      toast.success(`${updated} sesion${updated === 1 ? '' : 'es'} actualizada${updated === 1 ? '' : 's'}`);
      onClose();
    } catch (err) {
      toast.error(err.message || 'No se pudieron actualizar las sesiones.');
      setBusy(false);
    }
  };

  return (
    <div className="cym__overlay" role="dialog" aria-modal="true" aria-labelledby="cym-title" {...overlayCloseProps(() => !busy && onClose())}>
      <div className="cym" ref={ref} onClick={e => e.stopPropagation()}>
        <div className="cym__head">
          <h2 id="cym-title" className="cym__title">Este ciclo ya está asignado</h2>
          <button type="button" className="cym__close" onClick={onClose} aria-label="Cerrar" disabled={busy}><X size={16} strokeWidth={2} aria-hidden="true" /></button>
        </div>
        <div className="cym__body">
          <p>
            Se ha guardado <strong>{cycle.name}</strong>. Las {assignments.length} sesion{assignments.length === 1 ? '' : 'es'} ya asignada{assignments.length === 1 ? '' : 's'} quedan
            congeladas: <strong>el cambio solo afecta a futuras asignaciones</strong>.
          </p>
          {step === 'notice' && affected.length > 0 && (
            <p>Puedes aplicarlo también a las {affected.length} que aún no se han hecho. Las ya hechas nunca se tocan{frozen > 0 ? ` (${frozen} se quedan como están)` : ''}.</p>
          )}
          {step === 'confirm' && (
            <>
              <p>Se actualizarán estas {affected.length} sesiones con el contenido nuevo (kg calculados con la Marca actual de cada cliente):</p>
              <ul className="cym__list">
                {affected.map(({ a, label }) => (
                  <li key={a.id}>
                    <span className="cym__who">{clientName(clientById.get(String(a.clientId)))}</span>
                    <span className="cym__muted">{formatDayKey(a.scheduledAt)}</span>
                    <span className="cym__muted">{label}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="cym__foot">
          {step === 'notice' && affected.length > 0 && (
            <button type="button" className="cym__btn cym__btn--primary" onClick={() => setStep('confirm')}>Actualizar sesiones aún no hechas</button>
          )}
          {step === 'confirm' && (
            <>
              <button type="button" className="cym__btn cym__btn--primary" onClick={run} disabled={busy}>{busy ? 'Actualizando…' : `Confirmar: actualizar ${affected.length}`}</button>
              <button type="button" className="cym__btn" onClick={() => setStep('notice')} disabled={busy}>Volver</button>
            </>
          )}
          {step === 'notice' && <button type="button" className="cym__btn" onClick={onClose}>{affected.length > 0 ? 'Dejarlas como están' : 'Entendido'}</button>}
        </div>
      </div>
    </div>
  );
}
