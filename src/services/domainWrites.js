// Escrituras de asignaciones y resultados que antes hacían las Cloud
// Functions saveAssignmentFn, rescheduleAssignmentFn y saveResultFn. Ahora
// van directas a Firestore, cada una en una transacción (documento + entrada
// de auditoría juntos, con control de versión), y la seguridad está en
// firestore.rules (workout_assignments, workout_results y audit_logs).

import { collection, doc, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore';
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

/** Cambia la fecha de una asignación (entrenador u owner). */
export async function rescheduleAssignmentTx(assignmentId, newDate, version) {
  const ref = doc(db, 'workout_assignments', String(assignmentId));

  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists()) throw new Error('Asignación no encontrada.');
    const current = snap.data();
    if (version !== undefined && (current.version || 0) !== version) throw new Error(CONFLICT_MSG);

    t.update(ref, {
      scheduledAt: newDate,
      version: (current.version || 0) + 1,
      updatedAt: new Date().toISOString()
    });

    auditEntry(t, {
      orgId: current.orgId,
      action: 'WORKOUT_ASSIGNMENT_RESCHEDULED',
      entityId: String(assignmentId),
      entityType: 'workout_assignment',
      details: { oldDate: current.scheduledAt ?? null, newDate }
    });
  });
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
