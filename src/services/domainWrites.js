// Escrituras de asignaciones y resultados que antes hacían las Cloud
// Functions saveAssignmentFn, rescheduleAssignmentFn y saveResultFn. Ahora
// van directas a Firestore, cada una en una transacción (documento + entrada
// de auditoría juntos, con control de versión), y la seguridad está en
// firestore.rules (workout_assignments, workout_results y audit_logs).

import { arrayRemove, arrayUnion, collection, deleteField, doc, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore';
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
    // Copia de un equipo: cambiarla de día es un cambio propio (el equipo ya no
    // la mueve); si vuelve al día del equipo, deja de serlo.
    if (current.teamAssignmentId && (!current.teamChanged || current.teamChanged === 'moved')) {
      update.teamChanged = newDate === current.teamDate ? deleteField() : 'moved';
    }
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
 * reactivarla. Las completadas no se cancelan. `byState`: se cancela porque el
 * cliente pasa a En pausa o Baja; si es de un equipo, volverá al reactivarse.
 */
export async function cancelAssignmentTx(assignmentId, reason = '', { byState = false } = {}) {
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
      ...(byState && current.teamAssignmentId ? { pausedByState: true } : {}),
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
      pausedByState: deleteField(),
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
 * no se toca. Si es la copia de un equipo, a esa persona se le apunta como
 * quitada ese día, para que no se le vuelva a crear. Devuelve los datos que tenía.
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
    const teamRef = current.teamAssignmentId ? doc(db, 'team_assignments', String(current.teamAssignmentId)) : null;
    const team = teamRef ? await t.get(teamRef) : null;
    if (team?.exists()) {
      t.update(teamRef, { [`excluded.${current.teamSessionId}`]: arrayUnion(String(current.clientId)), updatedAt: new Date().toISOString() });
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

// ── Asignaciones de equipo (fase 16-17 · parte 4) ─────────────────────────

/** Crea una asignación de equipo con su entrada de auditoría. */
export async function createTeamTx(team) {
  const ref = doc(db, 'team_assignments', String(team.id));
  await runTransaction(db, async (t) => {
    t.set(ref, clean(team));
    auditEntry(t, { orgId: team.orgId, action: 'TEAM_ASSIGNED', entityId: String(team.id), entityType: 'team_assignment', details: { groupId: team.groupId, name: team.name ?? null, sessions: Object.keys(team.sessions || {}).length } });
  });
}

/** Cambia una asignación de equipo. `change(team)` devuelve los campos (se
 *  admiten rutas con puntos, "sessions.s0.date") o null para no hacer nada. */
export async function updateTeamTx(teamId, action, change) {
  const ref = doc(db, 'team_assignments', String(teamId));
  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists()) throw new Error('La asignación de este equipo ya no existe.');
    const team = { ...snap.data(), id: snap.id };
    const update = change(team);
    if (!update) return;
    t.update(ref, { ...update, updatedAt: new Date().toISOString() });
    auditEntry(t, { orgId: team.orgId, action, entityId: String(teamId), entityType: 'team_assignment', details: { groupId: team.groupId, name: team.name ?? null } });
  });
}

/** Vuelve a incluir a alguien en una sesión de su equipo. */
export async function includeInTeamTx(teamId, sid, clientId) {
  await updateTeamTx(teamId, 'TEAM_MEMBER_RESTORED', () => ({ [`excluded.${sid}`]: arrayRemove(String(clientId)) }));
}

/**
 * Escribe un trozo del plan de un equipo (como mucho unas 40 sesiones), todo
 * a la vez y comprobando cada documento en ese momento: crear solo si no
 * existe, cambiar y quitar solo si sigue sin hacer. Así, dos pantallas
 * abiertas a la vez no duplican ni pisan nada.
 *   creates: [{ id, sid, clientId, data }] · updates: [{ id, sid, data }] · removes: [id]
 * Devuelve { created, updated, removed } (los datos de lo creado; ids del resto).
 */
export async function applyTeamChunkTx(team, batch, attempt = 1) {
  try {
    return await teamChunkTx(team, batch);
  } catch (err) {
    // Si otra pestaña acaba de quitar una de estas sesiones, las reglas
    // rechazan borrarla otra vez: se vuelve a leer y se sigue con el resto.
    if (attempt >= 3 || !['permission-denied', 'aborted', 'failed-precondition', 'not-found'].includes(err?.code)) throw err;
    return applyTeamChunkTx(team, batch, attempt + 1);
  }
}

async function teamChunkTx(team, { creates = [], updates = [], removes = [] }) {
  const refOf = (id) => doc(db, 'workout_assignments', String(id));
  const teamRef = doc(db, 'team_assignments', String(team.id));
  let done = null;
  await runTransaction(db, async (t) => {
    done = { created: [], updated: [], removed: [] };
    const all = [...creates, ...updates, ...removes.map(id => ({ id }))];
    const [teamSnap, ...snaps] = await Promise.all([t.get(teamRef), ...all.map(x => t.get(refOf(x.id)))]);
    const fresh = teamSnap.exists() ? teamSnap.data() : null;
    const now = new Date().toISOString();
    const upToDate = (x) => fresh?.status === 'active' && fresh.sessions?.[x.sid] && !fresh.sessions[x.sid].deleted && fresh.sessions[x.sid].rev === x.data.teamRev;

    creates.forEach((x, i) => {
      if (snaps[i].exists() || !upToDate(x) || (fresh.excluded?.[x.sid] || []).includes(String(x.clientId))) return;
      const data = clean({ ...x.data, version: 1, createdAt: now, updatedAt: now });
      t.set(refOf(x.id), data);
      done.created.push(data);
    });
    updates.forEach((x, i) => {
      const snap = snaps[creates.length + i];
      const cur = snap.exists() ? snap.data() : null;
      if (!cur || !upToDate(x) || cur.lastResultId) return;
      const parked = cur.status === 'cancelled' && cur.pausedByState;
      if (!parked && !['pending', 'missed', undefined].includes(cur.status)) return;
      if (cur.teamChanged && !parked) return;
      const date = String((cur.teamChanged ? cur.scheduledAt : x.data.scheduledAt) || '').slice(0, 10);
      t.update(refOf(x.id), {
        ...(cur.teamChanged ? {} : clean(x.data)),
        status: date >= localTodayKey() ? 'pending' : (cur.status === 'cancelled' ? 'missed' : cur.status || 'pending'),
        ...(parked ? { statusBeforeCancel: deleteField(), cancelReason: deleteField(), cancelledAt: deleteField(), cancelledBy: deleteField(), pausedByState: deleteField() } : {}),
        version: (cur.version || 0) + 1,
        updatedAt: now
      });
      done.updated.push(x.id);
    });
    removes.forEach((id, i) => {
      const snap = snaps[creates.length + updates.length + i];
      const cur = snap.exists() ? snap.data() : null;
      if (!cur || cur.lastResultId) return;
      if (!(['pending', 'missed', undefined].includes(cur.status) || (cur.status === 'cancelled' && cur.pausedByState))) return;
      t.delete(refOf(id));
      done.removed.push(id);
    });
    if (done.created.length + done.updated.length + done.removed.length > 0) {
      auditEntry(t, {
        orgId: team.orgId, action: 'TEAM_SYNCED', entityId: String(team.id), entityType: 'team_assignment',
        details: { created: done.created.map(a => a.id), updated: done.updated, removed: done.removed }
      });
    }
  });
  return done;
}

/**
 * Cambia la sesión de UNA persona (su copia), solo si sigue sin hacer.
 *   changed   'swapped' | 'edited': deja de seguir al equipo
 *   null      vuelve a la del equipo (data trae lo del equipo)
 */
export async function changePersonSessionTx(assignmentId, data, changed) {
  const ref = doc(db, 'workout_assignments', String(assignmentId));
  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists()) throw new Error('Esta sesión ya no existe.');
    const cur = snap.data();
    const back = changed === null;
    if (cur.lastResultId || !(['pending', 'missed', undefined].includes(cur.status) || (back && cur.status === 'cancelled'))) {
      throw new Error('Ya la ha empezado o hecho: no se puede cambiar.');
    }
    t.update(ref, {
      ...clean(data),
      ...(back
        ? { teamChanged: deleteField(), status: 'pending', statusBeforeCancel: deleteField(), cancelReason: deleteField(), cancelledAt: deleteField(), cancelledBy: deleteField(), pausedByState: deleteField() }
        : (cur.teamAssignmentId ? { teamChanged: changed } : {})),
      version: (cur.version || 0) + 1,
      updatedAt: new Date().toISOString()
    });
    auditEntry(t, {
      orgId: cur.orgId, action: back ? 'PERSON_SESSION_RESTORED' : 'PERSON_SESSION_CHANGED', entityId: String(assignmentId), entityType: 'workout_assignment',
      details: { clientId: cur.clientId, change: changed, name: data.plannedSnapshot?.name ?? null }
    });
  });
}

/** Programa de un equipo para una persona: se crea si no existe. */
export async function createProgramAssignmentTx(pa) {
  const ref = doc(db, 'program_assignments', String(pa.id));
  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    if (snap.exists()) return;
    const now = new Date().toISOString();
    t.set(ref, clean({ ...pa, createdAt: now, updatedAt: now }));
  });
}
