/* Asignaciones de equipo (fase 16-17 · parte 4): qué hay que crear, cambiar o
   quitar para que cada deportista tenga lo de su equipo. Aquí solo se decide
   (sin Firestore, con tests); lo escribe services/teamSync.js.

   Documento team_assignments/{id}:
     groupId            grupo o subgrupo
     scopeCoachId       si lo asigna un entrenador que no es owner, solo sus clientes
     kind               'session' | 'program' (programId, startDate)
     status             'active' | 'cancelling' | 'cancelled'
     sessions           { [sid]: { workoutId, date, snap, occ, rev, snapRev, deleted } }
     snaps              { [clave]: copia de la sesión del equipo }
     excluded           { [sid]: [clientId] }  a quien se le quitó ese día
   Copia de cada deportista (workout_assignments):
     teamAssignmentId, teamSessionId, teamGroupId
     teamRev, teamSnapRev   versión del equipo que ya tiene
     teamDate               día del equipo al copiarla
     teamChanged            'swapped' | 'edited' | 'moved': cambio propio, no se pisa
     pausedByState          cancelada al pasar al cliente a En pausa o Baja */
import { clientInGroup, getClientSubgroupIds } from './clientGroups';
import { isTrackedClient } from './clientState';

const dayOf = (a) => String(a?.scheduledAt || '').slice(0, 10);
const isPending = (a) => !a.status || a.status === 'pending';
/** Sin hacer y sin nada apuntado: lo único que el equipo puede tocar. */
export const isOpenCopy = (a) => (isPending(a) || a.status === 'missed') && !a.lastResultId;

/** Id fijo por equipo, deportista y sesión (cada sesión es de un día). */
export const teamCopyId = (teamId, clientId, sid) => `ta_${teamId}_${clientId}_${sid}`;
export const teamProgramId = (teamId, clientId) => `tp_${teamId}_${clientId}`;

const available = (c) => isTrackedClient(c) && c.status !== 'inactive' && c.status !== 'archived' && !c.archived;

/** 'in' | 'out' | 'unknown'. Con 'unknown' (grupo o subgrupo borrado, catálogo
 *  a medio cargar, cliente que ha pasado a otro entrenador) no se quita nada. */
export function teamMembership(team, client, { groups, subgroups }) {
  if (team.scopeCoachId && String(client.coachId || '') !== String(team.scopeCoachId)) return 'unknown';
  const known = new Set([...groups, ...subgroups].map(g => String(g.id)));
  if (!known.has(String(team.groupId))) return 'unknown';
  if (clientInGroup(client, team.groupId, subgroups)) return 'in';
  return getClientSubgroupIds(client).some(id => !known.has(id)) ? 'unknown' : 'out';
}

/** Deportistas que recibirían hoy lo de un grupo. */
export const teamMembers = (team, clients, catalog) => clients.filter(c => available(c) && teamMembership(team, c, catalog) === 'in');

/**
 * Plan de un equipo.
 *   clients      fichas que ve quien sincroniza (las demás no se tocan)
 *   catalog      { groups, subgroups }
 *   assignments  sesiones asignadas de esos clientes (con las copias del equipo)
 *   programs     asignaciones de programa de esos clientes
 *   initial      true al asignar: también crea los días ya pasados que se eligieron
 */
export function planTeam(team, { clients, catalog, assignments, programs = [], todayKey, initial = false }) {
  const plan = { create: [], update: [], remove: [], programCreate: [], programActivate: [], programCancel: [] };
  const ending = team.status !== 'active';
  const sessions = Object.entries(team.sessions || {}).sort((a, b) => a[1].date.localeCompare(b[1].date) || a[0].localeCompare(b[0], 'es', { numeric: true }));
  const byId = new Map(assignments.map(a => [String(a.id), a]));
  // Lo que cada uno ya tiene ese día, venga de donde venga.
  const has = new Set(assignments.filter(a => a.status !== 'cancelled').map(a => `${a.clientId}|${a.workoutId}|${dayOf(a)}`));
  const paById = new Map(programs.map(p => [String(p.id), p]));

  for (const client of clients) {
    const cid = String(client.id);
    const state = teamMembership(team, client, catalog);
    const active = available(client);
    const pa = team.kind === 'program' ? paById.get(teamProgramId(team.id, cid)) : null;
    // Programa quitado a mano a esta persona: no se le vuelve a dar.
    const programOff = pa?.status === 'cancelled' && !pa.teamLeft;
    let copies = 0;
    let created = 0;

    for (const [sid, s] of sessions) {
      const id = teamCopyId(team.id, cid, sid);
      const copy = byId.get(id);
      if (copy) {
        copies += 1;
        const parked = copy.status === 'cancelled' && copy.pausedByState;
        const free = isPending(copy) && !copy.lastResultId;
        if (ending) {
          if (free || parked) plan.remove.push(copy);
        } else if (state === 'out') {
          if ((free && dayOf(copy) >= todayKey) || parked) plan.remove.push(copy);
        } else if (s.deleted) {
          if ((isOpenCopy(copy) || parked) && !copy.teamChanged) plan.remove.push(copy);
        } else if (parked) {
          const date = copy.teamChanged ? dayOf(copy) : s.date;
          if (state === 'in' && active && date >= todayKey) plan.update.push({ copy, sid, keepOwn: !!copy.teamChanged });
        } else if (isOpenCopy(copy) && !copy.teamChanged && (Number(copy.teamRev) || 0) !== s.rev && (isPending(copy) || s.date >= todayKey)) {
          plan.update.push({ copy, sid, keepOwn: false });
        }
        continue;
      }
      if (ending || state !== 'in' || !active || s.deleted || programOff) continue;
      if (s.date < todayKey && !initial) continue;
      if ((team.excluded?.[sid] || []).map(String).includes(cid)) continue;
      const key = `${cid}|${s.workoutId}|${s.date}`;
      if (has.has(key)) continue;
      has.add(key);
      plan.create.push({ id, clientId: cid, sid });
      created += 1;
    }

    if (team.kind !== 'program') continue;
    if (ending || state === 'out') {
      if (pa && pa.status === 'active') plan.programCancel.push({ pa, left: !ending });
    } else if (state === 'in' && active && created > 0) {
      if (!pa) plan.programCreate.push(cid);
      else if (pa.status === 'cancelled' && pa.teamLeft) plan.programActivate.push(pa);
    } else if (!pa && copies > 0) {
      plan.programCreate.push(cid);
    }
  }
  return plan;
}

export const planIsEmpty = (p) => Object.values(p).every(list => list.length === 0);

/**
 * Cuántas apariciones de un ciclo lleva ya el equipo: la siguiente a la última
 * que se le asignó. Si nunca se le asignó como equipo, la que más se repite
 * entre sus deportistas (`memberUses`), que venían de copias sueltas.
 */
export function teamCycleUses(teams, groupId, cycleId, memberUses = []) {
  let next = 0;
  for (const t of teams) {
    if (String(t.groupId) !== String(groupId) || t.status !== 'active') continue;
    for (const s of Object.values(t.sessions || {})) {
      if (s.deleted) continue;
      for (const b of t.snaps?.[s.snap]?.blocks || []) {
        if (b.type === 'cycle' && String(b.cycleId) === String(cycleId) && s.occ?.[b.id] !== undefined) next = Math.max(next, Number(s.occ[b.id]) + 1);
      }
    }
  }
  if (next > 0 || memberUses.length === 0) return next;
  const times = new Map();
  memberUses.forEach(n => times.set(n, (times.get(n) || 0) + 1));
  return [...times].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}
