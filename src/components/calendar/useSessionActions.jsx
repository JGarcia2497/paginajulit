import { useCallback, useState } from 'react';
import { storage } from '../../services/storage';
import { toast } from '../../utils/toast';
import { sessionState } from '../../utils/sessionStatus';
import { formatShortDay } from '../today/todayUtils';
import AssignmentDetailModal from '../AssignmentDetailModal';
import SessionMenu from './SessionMenu';
import CancelSessionDialog from './CancelSessionDialog';

/* Lo que se puede hacer con una sesión desde cualquier calendario (Hoy,
   Agenda, seguimiento de semanas): abrirla, reprogramarla (también
   arrastrando, con "Deshacer" en el aviso), cancelarla con motivo y
   reactivarla. Devuelve:
     openMenu(ev, rect, { reschedule })  abre el menú junto al chip
     moveSession(ev, nuevaFecha)         reprograma (arrastrar y soltar)
     layer                               JSX con el menú y las ventanas
   onChanged() se llama tras cada cambio para recargar los datos.
   holidayOf(dateKey) (opcional) avisa si el día nuevo es festivo. */
export function useSessionActions({ onChanged, holidayOf } = {}) {
  const [menu, setMenu] = useState(null);       // { event, rect, reschedule }
  const [detail, setDetail] = useState(null);   // evento abierto
  const [cancelling, setCancelling] = useState(null);

  const withState = (ev) => (ev.state ? ev : { ...ev, state: sessionState(ev) });

  const openMenu = useCallback((ev, rect = null, { reschedule = false } = {}) => {
    setMenu({ event: withState(ev), rect, reschedule });
  }, []);

  const warnHoliday = (date) => {
    const h = holidayOf?.(date);
    if (h) toast.info(`Ojo: el ${formatShortDay(date)} es festivo (${h.name}${h.tentative ? ', pendiente de confirmar' : ''}).`);
  };

  const moveSession = useCallback(async (ev, newDate) => {
    try {
      const prev = await storage.rescheduleWorkoutAssignment(ev.assignmentId, newDate);
      onChanged?.();
      toast.success(`${ev.clientName}: sesión movida al ${formatShortDay(newDate)}`, {
        action: {
          label: 'Deshacer',
          onClick: async () => {
            try {
              await storage.rescheduleWorkoutAssignment(ev.assignmentId, prev?.oldDate || ev.date, { restoreStatus: prev?.oldStatus });
              toast.info('Cambio deshecho');
              onChanged?.();
            } catch (err) {
              toast.error('No se pudo deshacer: ' + err.message);
            }
          }
        }
      });
      warnHoliday(newDate);
    } catch (err) {
      toast.error('No se pudo reprogramar: ' + err.message);
      throw err;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onChanged, holidayOf]);

  const cancelSession = async (ev, reason) => {
    try {
      await storage.cancelWorkoutAssignment(ev.assignmentId, reason);
      toast.success(`Sesión de ${ev.clientName} cancelada`, {
        action: { label: 'Deshacer', onClick: () => reactivate(ev, true) }
      });
      onChanged?.();
    } catch (err) {
      toast.error('No se pudo cancelar: ' + err.message);
      throw err;
    }
  };

  const reactivate = async (ev, isUndo = false) => {
    try {
      await storage.reactivateWorkoutAssignment(ev.assignmentId);
      toast.success(isUndo ? 'Cancelación deshecha' : `Sesión de ${ev.clientName} reactivada`);
      onChanged?.();
    } catch (err) {
      toast.error('No se pudo reactivar: ' + err.message);
    }
  };

  const layer = (
    <>
      {menu && (
        <SessionMenu
          key={menu.event.id}
          event={menu.event}
          anchorRect={menu.rect}
          startInReschedule={menu.reschedule}
          holidayOf={holidayOf}
          onClose={() => setMenu(null)}
          onOpen={(ev) => setDetail(ev)}
          onReschedule={moveSession}
          onCancel={(ev) => setCancelling(ev)}
          onReactivate={(ev) => reactivate(ev)}
        />
      )}
      {detail && (
        <AssignmentDetailModal
          event={detail}
          readOnly={false}
          onClose={() => setDetail(null)}
          onRescheduleClick={(ev) => openMenu(ev, null, { reschedule: true })}
        />
      )}
      {cancelling && (
        <CancelSessionDialog
          event={cancelling}
          onClose={() => setCancelling(null)}
          onConfirm={cancelSession}
        />
      )}
    </>
  );

  return { openMenu, moveSession, layer };
}
