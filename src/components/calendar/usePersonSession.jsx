import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { storage } from '../../services/storage';
import { editPersonSession, restoreTeamSession, swapPersonSession } from '../../services/teamSync';
import { editableSession } from '../../utils/sessionCopy';
import { createFocusTrap } from '../../utils/focusTrap';
import { overlayCloseProps } from '../../utils/overlayClose';
import { toast } from '../../utils/toast';
import { formatLongDay } from '../today/todayUtils';
import FilterSelect from '../ui/FilterSelect';
import SessionCopyEditor from './SessionCopyEditor';
import '../assign/WorkoutAssignmentModal.css';
import './SessionMenu.css';

/** ¿Se puede cambiar solo a esta persona? (sin hacer y sin empezar) */
export const canChangePerson = (ev) => ev?.type === 'workout' && !!ev.assignmentId && ['pending', 'missed', undefined].includes(ev.status);

/* Cambios a una sola persona, desde la lista del equipo, el menú de la sesión
   o su ficha: cambiarle la sesión por otra, editar sus ejercicios (en su
   copia), quitársela y volver a la del equipo. Los cambios del equipo ya no la
   pisan. Devuelve las acciones y `layer`, con sus ventanas.
   onChanged(info): tras cada cambio (info.deletedId al quitársela). */
export function usePersonSession({ onChanged } = {}) {
  const [swapping, setSwapping] = useState(null);
  const [editing, setEditing] = useState(null); // { ev, session }

  const edit = useCallback(async (ev) => {
    try {
      const a = await storage.getWorkoutAssignmentById(ev.assignmentId);
      if (!a) throw new Error('esta sesión ya no existe.');
      setEditing({ ev, session: editableSession(a) });
    } catch (err) {
      toast.error('No se pudo abrir: ' + err.message);
    }
  }, []);

  const remove = useCallback(async (ev) => {
    if (!window.confirm(`¿Quitarle «${ev.title}» del ${formatLongDay(ev.date)} a ${ev.clientName}?${ev.teamAssignmentId ? '\nEl resto del equipo la conserva.' : ''}`)) return;
    try {
      await storage.deleteWorkoutAssignment(ev.assignmentId);
      toast.success(`Sesión quitada a ${ev.clientName}`);
      onChanged?.({ deletedId: String(ev.assignmentId) });
    } catch (err) {
      toast.error(err.code === 'has-results' ? 'No se puede quitar: ya ha apuntado datos en esta sesión.' : 'No se pudo quitar: ' + err.message);
    }
  }, [onChanged]);

  // ev: { teamAssignmentId, teamSessionId, clientId, clientName }
  const restore = useCallback(async (ev) => {
    try {
      await restoreTeamSession(ev.teamAssignmentId, ev.teamSessionId, ev.clientId);
      toast.success(`${ev.clientName} vuelve a la sesión del equipo`);
      onChanged?.();
    } catch (err) {
      toast.error('No se pudo volver a la del equipo: ' + err.message);
    }
  }, [onChanged]);

  const layer = (
    <>
      {swapping && (
        <SwapSessionDialog event={swapping} onClose={() => setSwapping(null)}
          onConfirm={async (workout) => {
            await swapPersonSession(swapping.assignmentId, workout);
            toast.success(`${swapping.clientName}: ahora tiene «${workout.name}»`);
            onChanged?.();
          }} />
      )}
      {editing && (
        <SessionCopyEditor title={`Editar sesión · ${editing.ev.clientName}`} session={editing.session} onClose={() => setEditing(null)}
          onSave={async (form) => {
            await editPersonSession(editing.ev.assignmentId, form);
            toast.success(`Sesión de ${editing.ev.clientName} cambiada`);
            setEditing(null);
            onChanged?.();
          }} />
      )}
    </>
  );
  return { swap: setSwapping, edit, remove, restore, layer, busy: Boolean(swapping || editing) };
}

/* Botones de las acciones para una sesión (`ev`) o para alguien a quien se le
   quitó (`ev` sin assignmentId). */
export function personActionsFor(ev, person, { canRestore = true } = {}) {
  const list = [];
  if (canChangePerson(ev)) {
    list.push({ key: 'swap', label: 'Cambiar por otra sesión', run: () => person.swap(ev) });
    list.push({ key: 'edit', label: 'Editar sus ejercicios', run: () => person.edit(ev) });
    list.push({ key: 'remove', label: 'Quitársela', danger: true, run: () => person.remove(ev) });
  }
  const own = ev.teamAssignmentId && (!ev.assignmentId || ev.status === 'cancelled' || (ev.teamChanged && canChangePerson(ev)));
  if (own && canRestore) list.unshift({ key: 'restore', label: 'Volver a la del equipo', run: () => person.restore(ev) });
  return list;
}

function SwapSessionDialog({ event, onClose, onConfirm }) {
  const [workouts, setWorkouts] = useState(null);
  const [sel, setSel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    let alive = true;
    storage.getWorkouts()
      .then(list => { if (alive) setWorkouts([...list].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'))); })
      .catch(err => { console.error(err); if (alive) { setWorkouts([]); setError('No se pudieron cargar las sesiones.'); } });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);
  useEffect(() => (ref.current ? createFocusTrap(ref.current, document.activeElement) : undefined), []);

  const submit = async (e) => {
    e.preventDefault();
    const w = workouts?.find(x => String(x.id) === sel);
    if (!w) { setError('Elige una sesión.'); return; }
    setBusy(true);
    try {
      await onConfirm(w);
      onClose();
    } catch (err) {
      setError(err.message || 'No se pudo cambiar.');
      setBusy(false);
    }
  };

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="swap-title" {...overlayCloseProps(() => !busy && onClose())}>
      <form className="el__modal scancel" ref={ref} onSubmit={submit}>
        <div className="wa__header">
          <h2 id="swap-title" className="wa__title">Cambiar por otra sesión</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar" disabled={busy}><X size={18} strokeWidth={2} aria-hidden="true" /></button>
        </div>
        <div className="scancel__body">
          <p><span className="scancel__who">{event.clientName}</span> · {event.title} · {formatLongDay(event.date)}</p>
          <FilterSelect className="fsel--field wa__fsel" value={sel} onChange={(v) => { setSel(v); setError(''); }}
            options={(workouts || []).map(w => ({ value: String(w.id), label: w.name || 'Sin nombre' }))}
            placeholder={workouts ? 'Elige una sesión' : 'Cargando…'} ariaLabel="Sesión nueva" searchPlaceholder="Buscar sesión…" clearable={false} />
          {error && <p className="wa__error" role="alert">{error}</p>}
        </div>
        <div className="scancel__actions">
          <button type="button" className="el__btn el__btn--ghost" onClick={onClose} disabled={busy}>Volver</button>
          <button type="submit" className="el__btn el__btn--primary" disabled={busy || !sel}>{busy ? 'Cambiando…' : 'Cambiar'}</button>
        </div>
      </form>
    </div>
  );
}
