/* Asignaciones de equipo en los calendarios (fase 16-17 · parte 5): las copias
   de un mismo equipo, sesión y día se juntan en UNA entrada. */

/** ¿Va con el equipo? La copia que alguien ha movido a otro día va suelta. */
export const isWithTeam = (ev) => !!ev.teamAssignmentId && !!ev.teamSessionId && (!ev.teamDate || ev.teamDate === ev.date);

/**
 * events: eventos del calendario con `state`. nameOf(groupId) → nombre corto.
 * Devuelve { teams, loose }: entradas de equipo y el resto, sin tocar.
 * done/total no cuentan a quien se le ha quitado (cancelada).
 */
export function groupTeamEvents(events, nameOf = () => null) {
  const loose = [];
  const map = new Map();
  for (const ev of events) {
    if (!isWithTeam(ev)) { loose.push(ev); continue; }
    const key = `${ev.teamAssignmentId}|${ev.teamSessionId}|${ev.date}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(ev);
  }
  const teams = [...map.values()].map(copies => {
    const live = copies.filter(c => c.state !== 'cancelled');
    const done = live.filter(c => c.state === 'completed').length;
    const lead = live.find(c => !c.teamChanged) || live[0] || copies[0];
    const name = nameOf(lead.teamGroupId) || 'Equipo';
    return {
      id: `team-${lead.teamAssignmentId}-${lead.teamSessionId}-${lead.date}`,
      type: 'team', date: lead.date, title: lead.title, clientName: name, teamName: name,
      teamAssignmentId: lead.teamAssignmentId, teamSessionId: lead.teamSessionId, teamGroupId: lead.teamGroupId,
      done, total: live.length,
      open: live.filter(c => c.state !== 'completed' && c.status !== 'in_progress' && !c.teamChanged).length,
      state: live.length === 0 ? 'cancelled' : done === live.length ? 'completed' : 'scheduled',
      clientIds: copies.map(c => String(c.clientId)),
    };
  });
  return { teams, loose };
}

/** ¿El equipo es este grupo, uno de sus subgrupos o el grupo que lo contiene? */
export function teamInGroupFilter(teamGroupId, filterId, subgroups) {
  const t = String(teamGroupId);
  const f = String(filterId);
  const parent = (id) => String(subgroups.find(s => String(s.id) === id)?.categoryId ?? '');
  return t === f || parent(t) === f || parent(f) === t;
}

/** Cómo está cada jugador: programada, hecha, no hecha, cambiada o quitada.
 *  `ev` es su copia (con `state`) o null si se le quitó y ya no existe. */
export function memberStatus(ev, formatDay = (d) => d) {
  if (!ev || ev.state === 'cancelled') return { key: 'removed', label: 'Quitada' };
  if (ev.state === 'completed') return { key: 'done', label: ev.teamChanged === 'swapped' ? `Hecha: ${ev.title}` : 'Hecha' };
  if (ev.teamChanged) {
    const other = ev.teamDate && ev.teamDate !== ev.date ? formatDay(ev.date) : '';
    const what = [ev.teamChanged === 'swapped' ? ev.title : '', other].filter(Boolean).join(' · ');
    return { key: 'changed', label: what ? `Cambiada: ${what}` : 'Cambiada' };
  }
  if (ev.state === 'missed') return { key: 'missed', label: 'No hecha' };
  return { key: 'scheduled', label: 'Programada' };
}
