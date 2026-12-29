import { useCallback, useState } from 'react';
import { storage } from '../../services/storage';
import { toast } from '../../utils/toast';
import { sessionState } from '../../utils/sessionStatus';
import { formatShortDay } from '../today/todayUtils';
import AssignmentDetailModal from '../AssignmentDetailModal';
import SessionMenu from './SessionMenu';
import CancelSessionDialog from './CancelSessionDialog';
import DeleteSessionDialog from './DeleteSessionDialog';
import TeamSessionWindow from './TeamSessionWindow';
import { personActionsFor, usePersonSession } from './usePersonSession';
import { moveTeamSession } from '../../services/teamSync';

/* Lo que se puede hacer con una sesión desde cualquier calendario (Hoy,
   Agenda, seguimiento de semanas): abrirla, reprogramarla (también
   arrastrando, con "Deshacer" en el aviso), cancelarla con motivo,
   reactivarla y borrarla. Devuelve:
     openMenu(ev, rect, { reschedule })  abre el menú junto al chip
     moveSession(ev, nuevaFecha)         reprograma (arrastrar y soltar)
   Con una entrada de equipo (type 'team'), abre la ventana del equipo o la
   mueve para todos los que la tienen pendiente.
     layer                               JSX con el menú y las ventanas
     busy                                hay un menú o una ventana abiertos
   onChanged(info) se llama tras cada cambio para recargar los datos; al
   borrar, info.deletedId es la asignación, para quitarla ya de la pantalla.
   holidayOf(dateKey) (opcional) avisa si el día nuevo es festivo. */
export function useSessionActions({ onChanged, holidayOf } = {}) {
  const [menu, setMenu] = useState(null);       // { event, rect, reschedule }
  const [detail, setDetail] = useState(null);   // evento abierto
  const [cancelling, setCancelling] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [team, setTeam] = useState(null);       // { event, rect }

  const person = usePersonSession({ onChanged });
  const closeTeam = useCallback(() => setTeam(null), []);
  const withState = (ev) => (ev.state ? ev : { ...ev, state: sessionState(ev) });

  const openMenu = useCallback((ev, rect = null, { reschedule = false } = {}) => {
    if (ev.type === 'team') setTeam({ event: ev, rect });
    else setMenu({ event: withState(ev), rect, reschedule });
  }, []);

  const warnHoliday = (date) => {
    const h = holidayOf?.(date);
    if (h) toast.info(`Ojo: el ${formatShortDay(date)} es festivo (${h.name}${h.tentative ? ', pendiente de confirmar' : ''}).`);
  };

  const moveSession = useCallback(async (ev, newDate) => {
    try {
      if (ev.type === 'team') {
        const move = async (date) => { await moveTeamSession(ev.teamAssignmentId, ev.teamSessionId, date); onChanged?.(); };
        await move(newDate);
        toast.success(`${ev.teamName}: sesión movida al ${formatShortDay(newDate)}`, {
          action: { label: 'Deshacer', onClick: () => move(ev.date).then(() => toast.info('Cambio deshecho'), err => toast.error('No se pudo deshacer: ' + err.message)) }
        });
        warnHoliday(newDate);
        return;
      }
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

  // Si resulta que tiene datos apuntados, el error lleva code 'has-results' y
  // la ventana ofrece cancelarla en su lugar.
  const deleteSession = async (ev) => {
    try {
      await storage.deleteWorkoutAssignment(ev.assignmentId);
      toast.success(`Sesión de ${ev.clientName} borrada`);
      onChanged?.({ deletedId: String(ev.assignmentId) });
    } catch (err) {
      if (err.code !== 'has-results') toast.error('No se pudo borrar: ' + err.message);
      throw err;
    }
  };

  const layer = (
    <>
      {team && <TeamSessionWindow key={team.event.id} event={team.event} rect={team.rect} holidayOf={holidayOf} onClose={closeTeam} onChanged={onChanged} />}
      {menu && (
        <SessionMenu
          key={menu.event.id}
          event={menu.event}
          anchorRect={menu.rect}
          startInReschedule={menu.reschedule}
          personActions={personActionsFor(menu.event, person)}
          holidayOf={holidayOf}
          onClose={() => setMenu(null)}
          onOpen={(ev) => setDetail(ev)}
          onReschedule={moveSession}
          onCancel={(ev) => setCancelling(ev)}
          onReactivate={(ev) => reactivate(ev)}
          onDelete={(ev) => setDeleting(ev)}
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
      {person.layer}
      {cancelling && (
        <CancelSessionDialog
          event={cancelling}
          onClose={() => setCancelling(null)}
          onConfirm={cancelSession}
        />
      )}
      {deleting && (
        <DeleteSessionDialog
          event={deleting}
          onClose={() => setDeleting(null)}
          onConfirm={deleteSession}
          onCancelInstead={(ev) => { setDeleting(null); setCancelling(ev); }}
        />
      )}
    </>
  );

  return { openMenu, moveSession, layer, busy: Boolean(menu || team || person.busy || detail || cancelling || deleting) };
}
