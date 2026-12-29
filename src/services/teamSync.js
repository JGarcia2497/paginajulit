/* Asignaciones de equipo (fase 16-17 · parte 4). `syncTeams` deja a cada
   deportista con lo que toca de sus equipos y se puede repetir las veces que
   haga falta: el id de cada copia es fijo (equipo + deportista + sesión) y
   nunca se crea dos veces. Las reglas están en utils/teamPlan.js.

   Se ejecuta al asignar, al cambiar los grupos o el estado de un cliente
   (storage.saveClient) y al abrir la web como entrenador. */
import { storage, generateUUID } from './storage.js';
import { sessionService } from './session.js';
import { createTeamTx, updateTeamTx, applyTeamChunkTx, changePersonSessionTx, createProgramAssignmentTx, includeInTeamTx } from './domainWrites.js';
import { loadGroupCatalog, getClientGroupIds, getClientSubgroupIds } from '../utils/clientGroups.js';
import { clientStateOf } from '../utils/clientState.js';
import { toDateKey } from '../utils/dateUtils.js';
import { planTeam, teamCopyId, teamCycleUses, teamMembers, teamProgramId } from '../utils/teamPlan.js';

const CHUNK = 40;
const isStaff = () => ['coach', 'owner'].includes(sessionService.getRole());
const plain = (o) => JSON.parse(JSON.stringify(o)); // sin undefined, que Firestore rechaza
const chunks = (list) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK));

// ── Avisar a los calendarios abiertos cuando algo ha cambiado ──
const listeners = new Set();
export const subscribeTeams = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const notify = () => listeners.forEach(fn => fn());

/** ¿Cambia algo que decide qué equipos le tocan? */
export function rosterChanged(before, after) {
  const key = (c) => JSON.stringify([[...getClientGroupIds(c)].sort(), [...getClientSubgroupIds(c)].sort(), clientStateOf(c), c.coachId || null, c.status || null]);
  return key(before) !== key(after);
}

/** La sesión tal como la tiene el equipo: los ciclos sin resolver, porque
 *  cada persona lleva los kg de sus Marcas. */
export const teamCopyOf = (w) => plain({
  id: String(w.id), name: w.name || 'Sesión', description: w.description || '', blocks: w.blocks || [],
  ...(w.estimatedDurationMinutes ? { estimatedDurationMinutes: w.estimatedDurationMinutes } : {}),
  ...(w.kindOverride ? { kindOverride: w.kindOverride } : {}),
});

/** Lo que lleva la copia de una persona de una sesión del equipo. */
async function copyData(team, clientId, sid, exercises) {
  const s = team.sessions[sid];
  return {
    orgId: team.orgId, clientId, workoutId: s.workoutId, scheduledAt: s.date, status: 'pending', cycleIds: [],
    ...(team.kind === 'program' ? { programAssignmentId: teamProgramId(team.id, clientId) } : {}),
    ...(await storage.buildPlannedSnapshot(team.snaps[s.snap], clientId, s.occ || null, exercises)),
    teamAssignmentId: team.id, teamSessionId: sid, teamGroupId: team.groupId, teamRev: s.rev, teamSnapRev: s.snapRev, teamDate: s.date,
  };
}

// En fila: dos sincronizaciones a la vez se estorbarían.
let queue = Promise.resolve();
const enqueue = (job) => { const run = queue.then(job, job); queue = run.catch(() => {}); return run; };

/**
 * Pone al día los equipos.
 *   teamIds    solo estos (mira todas sus copias); si no, los activos
 *   clientIds  solo estos clientes
 *   initial    true al asignar: crea también los días pasados elegidos
 * Devuelve { created, updated, removed }.
 */
export const syncTeams = (options = {}) => enqueue(() => runSync(options));

async function runSync({ teamIds = null, clientIds = null, initial = false } = {}) {
  const total = { created: [], updated: 0, removed: 0 };
  if (!isStaff()) return total;
  const teams = teamIds
    ? (await Promise.all(teamIds.map(id => storage.getTeamAssignment(id)))).filter(Boolean)
    : (await storage.getTeamAssignments()).filter(t => t.status !== 'cancelled');
  if (teams.length === 0) return total;

  const todayKey = toDateKey(new Date());
  const [allClients, catalog] = await Promise.all([storage.getClients(), loadGroupCatalog()]);
  const clients = clientIds ? allClients.filter(c => clientIds.map(String).includes(String(c.id))) : allClients;
  if (clients.length === 0) return total;

  // Sesiones que ya tienen: las del cliente, o las de todos desde el primer día
  // que hace falta. Si se piden equipos concretos, también sus copias pasadas.
  const oneClient = clientIds?.length === 1;
  const firstDay = initial ? [todayKey, ...teams.flatMap(t => Object.values(t.sessions || {}).map(s => s.date))].sort()[0] : todayKey;
  const [base, programs, ...own] = await Promise.all([
    oneClient ? storage.getWorkoutAssignments(clientIds[0]) : storage.getWorkoutAssignmentsInRange(firstDay, '9999-12-31'),
    teams.some(t => t.kind === 'program') ? storage.getProgramAssignments(oneClient ? clientIds[0] : null) : Promise.resolve([]),
    ...(teamIds && !oneClient ? teams.map(t => storage.getTeamCopies(t.id)) : []),
  ]);
  const assignments = [...new Map([...base, ...own.flat()].map(a => [String(a.id), a])).values()];
  let exercises = null;

  for (const team of teams) {
    const plan = planTeam(team, { clients, catalog, assignments, programs, todayKey, initial });
    const orgId = team.orgId;

    for (const cid of plan.programCreate) {
      const pa = {
        id: teamProgramId(team.id, cid), orgId, clientId: cid, groupId: null, programId: team.programId, startDate: team.startDate,
        status: 'active', progressPercentage: 0, forceOverlap: true, teamAssignmentId: team.id, teamGroupId: team.groupId,
      };
      await createProgramAssignmentTx(pa);
      programs.push(pa);
    }
    for (const pa of plan.programActivate) await storage.saveProgramAssignment({ ...pa, status: 'active', teamLeft: false, cancelledAt: null });

    const dataFor = async (clientId, sid) => {
      exercises = exercises || await storage.getExercises();
      return copyData(team, clientId, sid, exercises);
    };
    const jobs = [
      ...plan.create.map(x => ({ kind: 'creates', x })),
      ...plan.update.map(x => ({ kind: 'updates', x })),
      ...plan.remove.map(copy => ({ kind: 'removes', x: { copy } })),
    ];
    const touched = new Set();
    for (const part of chunks(jobs)) {
      const batch = { creates: [], updates: [], removes: [] };
      await Promise.all(part.map(async ({ kind, x }) => {
        if (kind === 'creates') batch.creates.push({ id: x.id, sid: x.sid, clientId: x.clientId, data: { id: x.id, ...(await dataFor(x.clientId, x.sid)) } });
        else if (kind === 'updates') {
          const s = team.sessions[x.sid];
          // Solo se ha movido: la copia (con sus kg) se queda como está.
          const sameSession = x.copy.teamSnapRev === s.snapRev;
          const data = sameSession
            ? { scheduledAt: s.date, teamDate: s.date, teamRev: s.rev }
            : await dataFor(String(x.copy.clientId), x.sid);
          batch.updates.push({ id: x.copy.id, sid: x.sid, data });
        } else batch.removes.push(x.copy.id);
      }));
      const done = await applyTeamChunkTx(team, batch);
      total.created.push(...done.created);
      total.updated += done.updated.length;
      total.removed += done.removed.length;
      assignments.push(...done.created);
      part.forEach(({ x }) => { const pid = x.copy ? x.copy.programAssignmentId : (team.kind === 'program' ? teamProgramId(team.id, x.clientId) : null); if (pid) touched.add(pid); });
    }

    for (const { pa, left } of plan.programCancel) {
      await storage.saveProgramAssignment({ ...pa, status: 'cancelled', cancelledAt: new Date().toISOString(), ...(left ? { teamLeft: true } : {}), forceOverlap: true });
    }
    for (const id of touched) await storage.updateAssignmentProgress(id).catch(err => console.error(err));
    // Un entrenador solo ve a los suyos: la cierra quien los ve a todos.
    if (team.status === 'cancelling' && !clientIds && (sessionService.getRole() === 'owner' || team.scopeCoachId)) {
      await updateTeamTx(team.id, 'TEAM_CANCELLED', () => ({ status: 'cancelled' }));
    }
  }
  if (total.created.length + total.updated + total.removed > 0) notify();
  return total;
}

/** Sin esperar ni molestar: si falla, se arregla sola al volver a abrir la web. */
export function syncTeamsLater(options) {
  if (!isStaff()) return;
  syncTeams(options).catch(err => console.error('No se pudieron poner al día los equipos:', err));
}

// Una vez por persona y por apertura de la web.
let openedFor = null;
export function syncTeamsOnOpen() {
  const uid = sessionService.getUserId();
  if (!uid || openedFor === uid) return;
  openedFor = uid;
  syncTeamsLater({});
}

// Un entrenador que no es el owner solo asigna a sus clientes.
const ownScope = () => (sessionService.getRole() === 'coach' ? { scopeCoachId: sessionService.getUserId() } : {});
/** Quién recibiría hoy lo de este grupo. */
export const membersOf = (groupId, clients, catalog) => teamMembers({ groupId, ...ownScope() }, clients, catalog);

/**
 * Asigna a un equipo.
 *   entries: [{ workoutId, date, occ }] · workouts: sesiones de la librería
 *   kind 'program' lleva además programId y startDate.
 * Devuelve { team, created, complete }.
 */
export async function assignToTeam({ groupId, kind = 'session', programId = null, startDate = null, name, entries, workouts }) {
  const orgId = sessionService.getOrgId();
  if (!orgId || !isStaff()) throw new Error('No tienes permiso para asignar.');
  const byId = new Map(workouts.map(w => [String(w.id), w]));
  const sessions = {};
  const snaps = {};
  entries.forEach((e, i) => {
    const w = byId.get(String(e.workoutId));
    if (!w) return;
    const snap = `w${Object.keys(snaps).length}`;
    const known = Object.keys(snaps).find(k => snaps[k].id === String(w.id));
    if (!known) snaps[snap] = teamCopyOf(w);
    sessions[`s${i}`] = { workoutId: String(w.id), date: e.date, snap: known || snap, rev: 1, snapRev: 1, ...(e.occ && Object.keys(e.occ).length ? { occ: e.occ } : {}) };
  });
  if (Object.keys(sessions).length === 0) throw new Error('Las sesiones elegidas ya no existen en la librería.');
  const now = new Date().toISOString();
  const team = {
    id: generateUUID(), orgId, groupId: String(groupId), kind, name: name || Object.values(snaps)[0].name, status: 'active',
    ...(kind === 'program' ? { programId: String(programId), startDate } : {}),
    ...ownScope(),
    sessions, snaps, excluded: {}, createdBy: sessionService.getUserId(), createdAt: now, updatedAt: now,
  };
  await createTeamTx(team);
  try {
    const res = await syncTeams({ teamIds: [team.id], initial: true });
    return { team, created: res.created, complete: true };
  } catch (err) {
    // Ya está guardada para el equipo: lo que falte se reparte al volver a abrir.
    console.error(err);
    return { team, created: [], complete: false };
  }
}

const openSession = (team, sid) => {
  const s = team.sessions?.[sid];
  if (!s || s.deleted || team.status !== 'active') throw new Error('Esta sesión del equipo ya no existe.');
  return s;
};

/** Mover, para todos los que la tienen pendiente y sin cambio propio. */
export async function moveTeamSession(teamId, sid, date) {
  await updateTeamTx(teamId, 'TEAM_SESSION_MOVED', team => ({ [`sessions.${sid}.date`]: date, [`sessions.${sid}.rev`]: openSession(team, sid).rev + 1 }));
  return syncTeams({ teamIds: [teamId] });
}

/** Editar sus ejercicios: cambia la copia del equipo, no la plantilla. */
export async function editTeamSession(teamId, sid, session) {
  const cycles = (session.blocks || []).filter(b => b.type === 'cycle' && b.cycleId);
  const teams = cycles.length > 0 ? await storage.getTeamAssignments() : [];
  await updateTeamTx(teamId, 'TEAM_SESSION_EDITED', (team) => {
    const s = openSession(team, sid);
    // Los ciclos que ya estaban conservan su aparición; uno nuevo usa la siguiente del equipo.
    const before = new Map((team.snaps[s.snap]?.blocks || []).map(b => [b.id, String(b.cycleId || '')]));
    const occ = Object.fromEntries(cycles.map(b => [b.id, before.get(b.id) === String(b.cycleId) && s.occ?.[b.id] !== undefined
      ? s.occ[b.id] : teamCycleUses(teams, team.groupId, b.cycleId)]));
    // Copia propia para este día: otros días pueden compartir la original.
    const key = `e_${sid}`;
    return { [`snaps.${key}`]: teamCopyOf({ ...session, id: s.workoutId }), [`sessions.${sid}.snap`]: key, [`sessions.${sid}.occ`]: occ, [`sessions.${sid}.rev`]: s.rev + 1, [`sessions.${sid}.snapRev`]: s.snapRev + 1 };
  });
  return syncTeams({ teamIds: [teamId] });
}

/** Borrar: quita lo que está sin hacer; lo hecho se conserva siempre. */
export async function deleteTeamSession(teamId, sid) {
  await updateTeamTx(teamId, 'TEAM_SESSION_DELETED', team => ({ [`sessions.${sid}.deleted`]: true, [`sessions.${sid}.rev`]: openSession(team, sid).rev + 1 }));
  return syncTeams({ teamIds: [teamId] });
}

/** Cancelar lo asignado a un equipo (un programa): quita lo pendiente a todos.
 *  Con `keepSessions`, el programa se da por cancelado y las sesiones se quedan. */
export async function cancelTeam(teamId, { keepSessions = false } = {}) {
  if (keepSessions) {
    await updateTeamTx(teamId, 'TEAM_CANCELLED', () => ({ status: 'cancelled', keptSessions: true }));
    const list = (await storage.getProgramAssignments()).filter(pa => pa.teamAssignmentId === teamId && pa.status === 'active');
    await storage.cancelProgramAssignments(list, { removePending: false });
    return { created: [], updated: 0, removed: 0 };
  }
  await updateTeamTx(teamId, 'TEAM_CANCELLING', team => (team.status === 'cancelled' ? null : { status: 'cancelling' }));
  return syncTeams({ teamIds: [teamId] });
}

// ── Cambios a una sola persona (parte 6) ──
// Aparición de un ciclo nuevo para esa persona, sin contar la sesión que cambia.
async function personOccurrences(a, blocks) {
  const occ = {};
  for (const b of (blocks || []).filter(x => x.type === 'cycle' && x.cycleId)) {
    const uses = await storage.countClientCycleUses(a.clientId, b.cycleId);
    occ[b.id] = Math.max(0, uses - ((a.cycleIds || []).includes(String(b.cycleId)) ? 1 : 0));
  }
  return occ;
}
const readCopy = async (id) => {
  const a = await storage.getWorkoutAssignmentById(id);
  if (!a) throw new Error('Esta sesión ya no existe.');
  return a;
};

/** Cambiarle la sesión por otra de la librería, ese mismo día. */
export async function swapPersonSession(assignmentId, workout) {
  const a = await readCopy(assignmentId);
  const built = await storage.buildPlannedSnapshot(workout, String(a.clientId), await personOccurrences(a, workout.blocks));
  await changePersonSessionTx(assignmentId, { cycleIds: [], ...built, workoutId: String(workout.id) }, 'swapped');
}

/** Editar sus ejercicios, sin tocar la plantilla ni a los demás. */
export async function editPersonSession(assignmentId, form) {
  const a = await readCopy(assignmentId);
  const built = await storage.buildPlannedSnapshot({ ...form, id: String(a.workoutId) }, String(a.clientId), await personOccurrences(a, form.blocks));
  // Si venía de un ciclo, esa aparición sigue contando como usada.
  await changePersonSessionTx(assignmentId, { ...built, cycleIds: [...new Set([...(a.cycleIds || []), ...(built.cycleIds || [])])] }, a.teamChanged === 'swapped' ? 'swapped' : 'edited');
}

/** Volver a la del equipo: con su sesión, su día y sus ejercicios. */
export async function restoreTeamSession(teamId, sid, clientId) {
  const team = await storage.getTeamAssignment(teamId);
  if (!team) throw new Error('la asignación del equipo ya no existe.');
  const s = openSession(team, sid);
  const id = teamCopyId(teamId, clientId, sid);
  if (await storage.getWorkoutAssignmentById(id)) {
    const { status: _status, ...data } = await copyData(team, String(clientId), sid, await storage.getExercises());
    await changePersonSessionTx(id, data, null);
    return;
  }
  if (s.date < toDateKey(new Date())) throw new Error('la sesión del equipo ya ha pasado.');
  await includeInTeamTx(teamId, sid, clientId);
  await syncTeams({ teamIds: [teamId], clientIds: [String(clientId)] });
}
