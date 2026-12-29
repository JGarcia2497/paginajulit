import { describe, it, expect } from 'vitest';
import { groupTeamEvents, memberStatus, teamInGroupFilter } from '../src/utils/teamEvents';

const ev = (clientId, x = {}) => ({ id: clientId, clientId, date: '2026-12-30', title: 'Gym A', status: 'pending', state: 'scheduled', teamAssignmentId: 'T', teamSessionId: 's0', teamGroupId: 's1', teamDate: '2026-12-30', ...x });

describe('entradas de equipo', () => {
  it('una sola entrada con hechas/total; quien se quitó no cuenta', () => {
    const { teams, loose } = groupTeamEvents([ev('a', { state: 'completed' }), ev('b'), ev('c', { state: 'cancelled' }), { id: 'x', clientId: 'a', date: '2026-12-30', state: 'scheduled' }], () => '1ª Nacional');
    expect(teams).toHaveLength(1);
    expect(teams[0]).toMatchObject({ teamName: '1ª Nacional', title: 'Gym A', done: 1, total: 2, open: 1, state: 'scheduled' });
    expect(loose.map(e => e.id)).toEqual(['x']);
  });
  it('la copia movida a otro día va suelta y el título es el del equipo', () => {
    const { teams, loose } = groupTeamEvents([ev('a', { title: 'Sin salto', teamChanged: 'swapped' }), ev('b'), ev('c', { date: '2026-12-31', teamChanged: 'moved' })]);
    expect(teams[0].title).toBe('Gym A');
    expect(loose).toHaveLength(1);
  });
  it('dos equipos el mismo día, dos entradas', () => {
    expect(groupTeamEvents([ev('a'), ev('a', { teamAssignmentId: 'U' })]).teams).toHaveLength(2);
  });
  it('estado de cada jugador', () => {
    expect(memberStatus(null).label).toBe('Quitada');
    expect(memberStatus(ev('a', { state: 'cancelled' })).label).toBe('Quitada');
    expect(memberStatus(ev('a')).label).toBe('Programada');
    expect(memberStatus(ev('a', { state: 'missed' })).label).toBe('No hecha');
    expect(memberStatus(ev('a', { state: 'completed' })).label).toBe('Hecha');
    expect(memberStatus(ev('a', { teamChanged: 'edited' })).label).toBe('Cambiada');
    expect(memberStatus(ev('a', { teamChanged: 'swapped', title: 'Sin salto' })).label).toBe('Cambiada: Sin salto');
    expect(memberStatus(ev('a', { teamChanged: 'moved', date: '2026-12-31' })).label).toBe('Cambiada: 2026-12-31');
  });
  it('filtro de grupo: el equipo, sus subgrupos y su grupo', () => {
    const subs = [{ id: 's1', categoryId: 'g1' }];
    expect(teamInGroupFilter('s1', 'g1', subs)).toBe(true);
    expect(teamInGroupFilter('g1', 's1', subs)).toBe(true);
    expect(teamInGroupFilter('g2', 'g1', subs)).toBe(false);
  });
});
