// Escrituras de asignaciones y resultados que antes hacían las Cloud
// Functions saveAssignmentFn, rescheduleAssignmentFn y saveResultFn. Ahora
// van directas a Firestore, cada una en una transacción (documento + entrada
// de auditoría juntos, con control de versión), y la seguridad está en
// firestore.rules (workout_assignments, workout_results y audit_logs).

import { collection, deleteField, doc, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, auth } from '../config/firebase';

const CONFLICT_MSG = 'Otra persona ha modificado este elemento a la vez. Recarga la página e inténtalo de nuevo.';

function actorId() {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Tienes que iniciar sesión.');
  return uid;
}

function auditEntry(t, entry) {
  t.set(doc(collection(db, 'audit_logs')), {
    ...entry,
    actorId: actorId(),
    createdAt: serverTimestamp()
  });
}

// Firestore rechaza los campos undefined.
function clean(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

/** Crea o edita una asignación (entrenador u owner). */
export async function saveAssignmentTx(assignment) {
  if (!assignment?.id || !assignment.orgId) throw new Error('Faltan datos de la asignación.');
  const ref = doc(db, 'workout_assignments', String(assignment.id));
  const now = new Date().toISOString();

  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    let currentVersion = 0;
    if (snap.exists()) {
      currentVersion = snap.data().version || 0;
      if (assignment.version && assignment.version !== currentVersion) throw new Error(CONFLICT_MSG);
    }

    const data = clean({ ...assignment, version: currentVersion + 1, updatedAt: now });
    if (!snap.exists()) data.createdAt = now;
    t.set(ref, data);

    auditEntry(t, {
      orgId: assignment.orgId,
      action: snap.exists() ? 'WORKOUT_ASSIGNMENT_UPDATED' : 'WORKOUT_ASSIGNED',
      entityId: String(assignment.id),
      entityType: 'workout_assignment',
      details: clean({
        clientId: assignment.clientId ?? null,
        workoutId: assignment.workoutId ?? null,
        date: assignment.scheduledAt ?? null
      })
    });
  });
}

function localTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Cambia la fecha de una asignación (entrenador u owner).
 * Una sesión "perdida" que se lleva a hoy o más adelante vuelve a estar
 * pendiente. `restoreStatus` (para "Deshacer") deja el estado que tenía.
 * Devuelve { oldDate, oldStatus } para poder deshacer.
 */
export async function rescheduleAssignmentTx(assignmentId, newDate, version, { restoreStatus } = {}) {
  const ref = doc(db, 'workout_assignments', String(assignmentId));
  let previous = null;

  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists()) throw new Error('Asignación no encontrada.');
    const current = snap.data();
    if (version !== undefined && (current.version || 0) !== version) throw new Error(CONFLICT_MSG);
    if (['completed', 'in_progress', 'cancelled'].includes(current.status) && !restoreStatus) {
      throw new Error('Esta sesión ya no se puede reprogramar.');
    }
    previous = { oldDate: current.scheduledAt ?? null, oldStatus: current.status ?? 'pending' };

    const update = {
      scheduledAt: newDate,
      version: (current.version || 0) + 1,
      updatedAt: new Date().toISOString()
    };
    if (restoreStatus) update.status = restoreStatus;
    else if (current.status === 'missed' && newDate >= localTodayKey()) update.status = 'pending';
    t.update(ref, update);

    auditEntry(t, {
      orgId: current.orgId,
      action: 'WORKOUT_ASSIGNMENT_RESCHEDULED',
      entityId: String(assignmentId),
      entityType: 'workout_assignment',
      details: { oldDate: current.scheduledAt ?? null, newDate }
    });
  });
  return previous;
}

/**
 * Cancela una sesión (entrenador u owner). No se borra: queda "cancelled"
 * con el motivo, quién y cuándo, y el estado que tenía para poder
 * reactivarla. Las completadas no se cancelan.
 */
export async function cancelAssignmentTx(assignmentId, reason = '') {
  const ref = doc(db, 'workout_assignments', String(assignmentId));
  const uid = actorId();
  let data = null;

  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists()) throw new Error('Asignación no encontrada.');
    const current = snap.data();
    if (current.status === 'cancelled') throw new Error('Esta sesión ya está cancelada.');
    if (current.status === 'completed') throw new Error('Una sesión completada no se puede cancelar.');
    const now = new Date().toISOString();

    t.update(ref, {
      status: 'cancelled',
      statusBeforeCancel: current.status || 'pending',
      cancelReason: (reason || '').trim(),
      cancelledAt: now,
      cancelledBy: uid,
      version: (current.version || 0) + 1,
      updatedAt: now
    });
    data = current;

    auditEntry(t, {
      orgId: current.orgId,
      action: 'WORKOUT_ASSIGNMENT_CANCELLED',
      entityId: String(assignmentId),
      entityType: 'workout_assignment',
      details: { clientId: current.clientId ?? null, date: current.scheduledAt ?? null, reason: (reason || '').trim() }
    });
  });
  return data;
}

/**
 * Reactiva una sesión cancelada: vuelve a pendiente (o a perdida si su fecha
 * ya pasó) y se quitan los datos de la cancelación.
 */
export async function reactivateAssignmentTx(assignmentId) {
  const ref = doc(db, 'workout_assignments', String(assignmentId));
  let data = null;

  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists()) throw new Error('Asignación no encontrada.');
    const current = snap.data();
    if (current.status !== 'cancelled') throw new Error('Esta sesión no está cancelada.');
    const date = (current.scheduledAt || '').split('T')[0];
    const status = date && date < localTodayKey() ? 'missed' : 'pending';

    t.update(ref, {
      status,
      statusBeforeCancel: deleteField(),
      cancelReason: deleteField(),
      cancelledAt: deleteField(),
      cancelledBy: deleteField(),
      version: (current.version || 0) + 1,
      updatedAt: new Date().toISOString()
    });
    data = { ...current, status };

    auditEntry(t, {
      orgId: current.orgId,
      action: 'WORKOUT_ASSIGNMENT_REACTIVATED',
      entityId: String(assignmentId),
      entityType: 'workout_assignment',
      details: { clientId: current.clientId ?? null, date: current.scheduledAt ?? null }
    });
  });
  return data;
}

/**
 * Borra una sesión asignada (entrenador u owner). No se puede deshacer, así
 * que solo vale para las que no tienen nada apuntado: ni completadas ni con
 * un resultado ligado (`lastResultId`, que saveResultTx deja en la
 * asignación en cuanto el deportista guarda algo). La sesión de la librería
 * no se toca. Devuelve los datos que tenía.
 */
export async function deleteAssignmentTx(assignmentId) {
  const ref = doc(db, 'workout_assignments', String(assignmentId));
  let data = null;

  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists()) throw new Error('Esta sesión ya no existe.');
    const current = snap.data();
    if (current.status === 'completed' || current.status === 'skipped') {
      throw new Error('Una sesión completada no se puede borrar.');
    }
    if (current.lastResultId) {
      const result = await t.get(doc(db, 'workout_results', String(current.lastResultId)));
      if (result.exists()) throw sessionHasResultsError();
    }

    t.delete(ref);
    data = current;

    auditEntry(t, {
      orgId: current.orgId,
      action: 'WORKOUT_ASSIGNMENT_DELETED',
      entityId: String(assignmentId),
      entityType: 'workout_assignment',
      details: {
        clientId: current.clientId ?? null,
        workoutId: current.workoutId ?? null,
        title: current.plannedSnapshot?.name ?? null,
        date: current.scheduledAt ?? null
      }
    });
  });
  return data;
}

/** Error reconocible (`code`) para ofrecer "Cancelar" en vez de "Borrar". */
export function sessionHasResultsError() {
  return Object.assign(new Error('Esta sesión tiene datos apuntados y no se puede borrar.'), { code: 'has-results' });
}

/**
 * Feedback y revisión del entrenador sobre un resultado. Escribe solo esos
 * campos (no el resultado entero) y la revisión va a nombre de quien la hace
 * y con la hora del servidor, como exigen las reglas.
 *   feedbackText: texto (undefined = no tocar el feedback)
 *   reviewed: true marca como revisado; false lo desmarca
 */
export async function reviewResult(resultId, { feedbackText, reviewed = true, reviewerName = '' } = {}) {
  const uid = actorId();
  const ref = doc(db, 'workout_results', String(resultId));
  const update = { updatedAt: new Date().toISOString() };
  if (feedbackText !== undefined) update.feedbackText = feedbackText;
  if (reviewed) {
    update.reviewedAt = serverTimestamp();
    update.reviewedBy = uid;
    update.reviewedByName = reviewerName || '';
  } else {
    update.reviewedAt = null;
    update.reviewedBy = null;
    update.reviewedByName = null;
  }
  await updateDoc(ref, update);
}

/**
 * Guarda el resultado de una sesión (el deportista o su entrenador) y, si va
 * ligado a una asignación, la marca "en curso" (borrador) o "completada"
 * (enviado) en la misma transacción.
 */
export async function saveResultTx(result) {
  if (!result?.id || !result.orgId || !result.clientId) throw new Error('Faltan datos del resultado.');
  const resultRef = doc(db, 'workout_results', String(result.id));
  const assignmentRef = result.assignmentId ? doc(db, 'workout_assignments', String(result.assignmentId)) : null;
  const now = new Date().toISOString();

  await runTransaction(db, async (t) => {
    // Todas las lecturas antes de cualquier escritura.
    let assignData = null;
    if (assignmentRef) {
      const assignSnap = await t.get(assignmentRef);
      if (!assignSnap.exists() || assignSnap.data().orgId !== result.orgId) {
        throw new Error('La sesión asignada ya no existe.');
      }
      assignData = assignSnap.data();
    }
    const snap = await t.get(resultRef);

    let currentVersion = 0;
    if (snap.exists()) {
      currentVersion = snap.data().version || 0;
      if (result.version && result.version !== currentVersion) throw new Error(CONFLICT_MSG);
    }

    const data = clean({ ...result, version: currentVersion + 1, updatedAt: now });
    if (!snap.exists()) {
      data.createdAt = now;
      // Un resultado nuevo nunca nace revisado ni con feedback.
      for (const key of ['feedbackText', 'reviewedAt', 'reviewedBy', 'reviewedByName']) delete data[key];
    } else {
      // El feedback y la marca de revisado del entrenador no los pisa quien
      // guarda el resultado (las reglas no dejan al deportista tocarlos).
      const prev = snap.data();
      for (const key of ['feedbackText', 'reviewedAt', 'reviewedBy', 'reviewedByName']) {
        if (prev[key] !== undefined) data[key] = prev[key];
        else delete data[key];
      }
      if (prev.createdAt !== undefined) data.createdAt = prev.createdAt;
    }
    t.set(resultRef, data);

    if (assignmentRef) {
      const update = { lastResultId: String(result.id), updatedAt: now };
      if (result.status === 'submitted') {
        update.status = 'completed';
      } else if (result.status === 'draft' && assignData.status !== 'completed' && assignData.status !== 'cancelled') {
        update.status = 'in_progress';
      }
      t.update(assignmentRef, update);
    }

    auditEntry(t, {
      orgId: result.orgId,
      action: snap.exists() ? 'WORKOUT_RESULT_UPDATED' : 'WORKOUT_RESULT_LOGGED',
      entityId: String(result.id),
      entityType: 'workout_result',
      details: { assignmentId: result.assignmentId ?? null, clientId: result.clientId }
    });
  });
}
