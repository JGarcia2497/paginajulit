// Estados de una sesión tal y como se pintan en toda la web (Hoy, Agenda,
// seguimiento de semanas, ficha del cliente y portal del deportista).
//
// En la base de datos cada asignación guarda su `status` en inglés
// (pending, in_progress, completed, missed, cancelled). Aquí se traducen a
// los cuatro estados que ve el usuario, cada uno con su color:
//   completada  → verde
//   programada  → índigo (pendiente o en curso, de hoy en adelante)
//   perdida     → naranja (sin hacer y con la fecha ya pasada)
//   cancelada   → gris (tachada; no cuenta como perdida ni en la adherencia)
// El color se enseña con un punto o una barrita lateral, nunca como fondo
// (ver docs/guia-estilo.md).

export const SESSION_STATES = {
  completed: { label: 'Completada', color: 'var(--green)', text: 'var(--green-text)' },
  scheduled: { label: 'Programada', color: 'var(--accent)', text: 'var(--accent-text)' },
  missed: { label: 'Perdida', color: 'var(--orange)', text: 'var(--orange-text)' },
  cancelled: { label: 'Cancelada', color: 'var(--gray-400)', text: 'var(--gray-500)' },
};

/** Orden de la leyenda. */
export const SESSION_STATE_ORDER = ['completed', 'scheduled', 'missed', 'cancelled'];

/** Festivo: fondo rojo muy suave del día (única excepción a "nada de fondos
 *  de color": el día entero es el que es festivo, no una sesión). */
export const HOLIDAY_COLOR = 'var(--red-soft)';
export const HOLIDAY_MARK = 'var(--red)';

/** Clave AAAA-MM-DD de hoy, en hora local. */
function localTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Estado visible de una asignación (o de un evento del calendario).
 *   status: el de la base de datos
 *   date:   AAAA-MM-DD de la sesión
 *   type:   'workout' (por defecto), 'free_session' o hitos de programa
 * Devuelve 'completed' | 'scheduled' | 'missed' | 'cancelled' | null (los
 * hitos de programa y los borradores de sesiones libres no tienen estado).
 */
export function sessionState({ status, date, type = 'workout' }, todayKey = localTodayKey()) {
  if (type === 'free_session') return status === 'submitted' ? 'completed' : null;
  if (type !== 'workout') return null;
  if (status === 'cancelled') return 'cancelled';
  if (status === 'completed' || status === 'skipped') return 'completed';
  if (status === 'missed') return 'missed';
  return date && date < todayKey ? 'missed' : 'scheduled';
}

/** Lo mismo, a partir de un documento de workout_assignments. */
export function assignmentState(a, todayKey) {
  return sessionState({ status: a?.status, date: (a?.scheduledAt || '').split('T')[0] }, todayKey);
}

export const sessionStateLabel = (state) => SESSION_STATES[state]?.label || '';
export const sessionStateColor = (state) => SESSION_STATES[state]?.color || 'var(--gray-400)';

/** ¿Se puede mover de día? Las completadas, en curso y canceladas, no. */
export function isReschedulable(status) {
  return !['completed', 'in_progress', 'cancelled', 'skipped'].includes(status);
}
