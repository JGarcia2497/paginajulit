import { describe, it, expect } from 'vitest';
import { planTeam, planIsEmpty, teamCopyId, teamProgramId, teamMembers, teamCycleUses } from '../src/utils/teamPlan';

const catalog = { groups: [{ id: 'g1' }, { id: 'g2' }], subgroups: [{ id: 's1', categoryId: 'g1' }, { id: 's2', categoryId: 'g1' }] };
const today = '2026-12-29';
const ses = (workoutId, date, x = {}) => ({ workoutId, date, snap: workoutId, rev: 1, snapRev: 1, ...x });
const team = (x = {}) => ({ id: 'T', groupId: 'g1', kind: 'session', status: 'active', sessions: { s0: ses('w1', '2026-12-28'), s1: ses('w1', '2026-12-30'), s2: ses('w2', '2027-01-04') }, excluded: {}, ...x });
const cli = (id, x = {}) => ({ id, groupIds: ['g1'], ...x });
const copy = (cid, sid, date, x = {}) => ({ id: teamCopyId('T', cid, sid), clientId: cid, workoutId: 'w1', scheduledAt: date, status: 'pending', teamAssignmentId: 'T', teamSessionId: sid, teamRev: 1, ...x });
const run = (t, clients, assignments = [], x = {}) => planTeam(t, { clients, catalog, assignments, todayKey: today, ...x });
const ids = (list) => list.map(x => x.id || x.copy.id);

describe('equipo: quién recibe', () => {
  it('quien entra recibe solo lo de hoy en adelante', () => {
    expect(ids(run(team(), [cli('a')]).create)).toEqual(['ta_T_a_s1', 'ta_T_a_s2']);
  });
  it('al asignar, también los días ya pasados que se eligieron', () => {
    expect(run(team(), [cli('a')], [], { initial: true }).create).toHaveLength(3);
  });
  it('estar en un subgrupo cuenta para su grupo, y no al revés', () => {
    expect(run(team(), [cli('a', { groupIds: [], subgroupIds: ['s1'] })]).create).toHaveLength(2);
    expect(run(team({ groupId: 's1' }), [cli('a')]).create).toHaveLength(0);
  });
  it('repetir la sincronización no crea nada más', () => {
    const t = team();
    const first = run(t, [cli('a')]);
    const now = first.create.map(c => copy('a', c.sid, t.sessions[c.sid].date, { workoutId: t.sessions[c.sid].workoutId }));
    expect(planIsEmpty(run(t, [cli('a')], now))).toBe(true);
  });
  it('en pausa o baja no reciben nada nuevo; al reactivarse, lo que quede', () => {
    for (const clientState of ['paused', 'left']) expect(planIsEmpty(run(team(), [cli('a', { clientState })]))).toBe(true);
    expect(run(team(), [cli('a', { clientState: 'active' })]).create).toHaveLength(2);
  });
  it('lo que se canceló al pausar vuelve al reactivarse, solo de hoy en adelante', () => {
    const parked = [copy('a', 's0', '2026-12-28', { status: 'cancelled', pausedByState: true }), copy('a', 's1', '2026-12-30', { status: 'cancelled', pausedByState: true })];
    expect(run(team(), [cli('a', { clientState: 'paused' })], parked).update).toHaveLength(0);
    expect(ids(run(team(), [cli('a')], parked).update)).toEqual(['ta_T_a_s1']);
  });
  it('si ya tenía esa misma sesión ese día, no se duplica; cancelada no cuenta', () => {
    const own = { id: 'x', clientId: 'a', workoutId: 'w1', scheduledAt: '2026-12-30', status: 'pending' };
    expect(ids(run(team(), [cli('a')], [own]).create)).toEqual(['ta_T_a_s2']);
    expect(run(team(), [cli('a')], [{ ...own, status: 'cancelled' }]).create).toHaveLength(2);
  });
  it('quien está en dos equipos recibe lo de los dos', () => {
    const a = cli('a', { groupIds: ['g1', 'g2'] });
    expect(run(team(), [a]).create).toHaveLength(2);
    expect(run(team({ id: 'U', groupId: 'g2' }), [a]).create).toHaveLength(2);
  });
  it('un entrenador solo asigna a los suyos', () => {
    const t = team({ scopeCoachId: 'k1' });
    expect(teamMembers(t, [cli('a', { coachId: 'k1' }), cli('b', { coachId: 'k2' })], catalog).map(c => c.id)).toEqual(['a']);
  });
});

describe('equipo: quien sale', () => {
  const out = cli('a', { groupIds: ['g2'] });
  it('pierde lo pendiente y conserva lo hecho, lo pasado y lo que tenga datos', () => {
    const list = [
      copy('a', 's0', '2026-12-28', { status: 'missed' }),
      copy('a', 's1', '2026-12-30', { status: 'completed', lastResultId: 'r' }),
      copy('a', 's2', '2027-01-04'),
    ];
    expect(ids(run(team(), [out], list).remove)).toEqual(['ta_T_a_s2']);
    expect(run(team(), [out], [copy('a', 's2', '2027-01-04', { status: 'in_progress', lastResultId: 'r' })]).remove).toHaveLength(0);
    expect(run(team(), [out], [copy('a', 's2', '2027-01-04', { lastResultId: 'r' })]).remove).toHaveLength(0);
  });
  it('no toca las sesiones que no son del equipo', () => {
    expect(planIsEmpty(run(team(), [out], [{ id: 'suelta', clientId: 'a', workoutId: 'w1', scheduledAt: '2026-12-30', status: 'pending' }]))).toBe(true);
  });
  it('si falta el grupo o el subgrupo en el catálogo, no quita nada', () => {
    const list = [copy('a', 's1', '2026-12-30')];
    expect(planIsEmpty(planTeam(team(), { clients: [cli('a', { groupIds: [], subgroupIds: ['s1'] })], catalog: { groups: catalog.groups, subgroups: [] }, assignments: list, todayKey: today }))).toBe(true);
    expect(planIsEmpty(planTeam(team(), { clients: [out], catalog: { groups: [], subgroups: [] }, assignments: list, todayKey: today }))).toBe(true);
  });
  it('no toca a los clientes que no ve quien sincroniza', () => {
    expect(planIsEmpty(run(team(), [], [copy('a', 's1', '2026-12-30')]))).toBe(true);
  });
});

describe('equipo: cambios de una persona', () => {
  it('lo quitado (excluido o cancelado) no se vuelve a crear', () => {
    expect(ids(run(team({ excluded: { s1: ['a'] } }), [cli('a')]).create)).toEqual(['ta_T_a_s2']);
    expect(ids(run(team(), [cli('a')], [copy('a', 's1', '2026-12-30', { status: 'cancelled' })]).create)).toEqual(['ta_T_a_s2']);
  });
  it('lo cambiado no se pisa al mover, editar o borrar la del equipo', () => {
    const own = (teamChanged) => [copy('a', 's1', '2026-12-30', { teamChanged }), copy('a', 's2', '2027-01-04')];
    for (const ch of ['swapped', 'edited', 'moved']) {
      const moved = team(); moved.sessions.s1 = ses('w1', '2026-12-31', { rev: 2 });
      expect(planIsEmpty(run(moved, [cli('a')], own(ch)))).toBe(true);
      const del = team(); del.sessions.s1.deleted = true;
      expect(planIsEmpty(run(del, [cli('a')], own(ch)))).toBe(true);
    }
  });
});

describe('equipo: mover, editar y borrar', () => {
  const all = (x) => [copy('a', 's1', '2026-12-30', x), copy('a', 's2', '2027-01-04')];
  it('mover o editar cambia lo pendiente; lo hecho no', () => {
    const t = team(); t.sessions.s1 = ses('w1', '2027-01-02', { rev: 2 });
    expect(ids(run(t, [cli('a')], all()).update)).toEqual(['ta_T_a_s1']);
    expect(run(t, [cli('a')], all({ status: 'completed' })).update).toHaveLength(0);
  });
  it('una no hecha se mueve si el día nuevo es de hoy en adelante', () => {
    const t = team(); t.sessions.s1 = ses('w1', '2027-01-02', { rev: 2 });
    expect(run(t, [cli('a')], all({ status: 'missed', scheduledAt: '2026-12-27' })).update).toHaveLength(1);
    t.sessions.s1.date = '2026-12-20';
    expect(run(t, [cli('a')], all({ status: 'missed', scheduledAt: '2026-12-27' })).update).toHaveLength(0);
  });
  it('borrar no quita lo hecho ni lo vuelve a crear', () => {
    const t = team(); t.sessions.s1.deleted = true;
    expect(ids(run(t, [cli('a'), cli('b')], [...all(), copy('b', 's1', '2026-12-30', { status: 'completed' }), copy('b', 's2', '2027-01-04')]).remove)).toEqual(['ta_T_a_s1']);
    expect(ids(run(t, [cli('c')]).create)).toEqual(['ta_T_c_s2']);
  });
});

describe('equipo: programas', () => {
  const prog = (x = {}) => team({ kind: 'program', programId: 'p', startDate: '2026-12-28', ...x });
  const pa = (x = {}) => ({ id: teamProgramId('T', 'a'), clientId: 'a', status: 'active', ...x });
  it('quien entra a medias recibe el programa y lo que queda', () => {
    const p = run(prog(), [cli('a')]);
    expect(p.programCreate).toEqual(['a']);
    expect(p.create).toHaveLength(2);
  });
  it('si el programa ya acabó, no recibe nada', () => {
    expect(planIsEmpty(run(prog({ sessions: { s0: ses('w1', '2026-12-01') } }), [cli('a')]))).toBe(true);
  });
  it('si se le quitó a mano, no se le vuelve a dar; si salió y vuelve, sí', () => {
    expect(planIsEmpty(run(prog(), [cli('a')], [], { programs: [pa({ status: 'cancelled' })] }))).toBe(true);
    expect(run(prog(), [cli('a')], [], { programs: [pa({ status: 'cancelled', teamLeft: true })] }).programActivate).toHaveLength(1);
  });
  it('quien sale deja el programa; cancelarlo quita lo pendiente a todos, también lo cambiado', () => {
    const list = [copy('a', 's1', '2026-12-30', { teamChanged: 'edited' }), copy('a', 's0', '2026-12-28', { status: 'completed' })];
    expect(run(prog(), [cli('a', { groupIds: [] })], list, { programs: [pa()] }).programCancel).toEqual([{ pa: pa(), left: true }]);
    const end = run(prog({ status: 'cancelling' }), [cli('a')], list, { programs: [pa()] });
    expect(ids(end.remove)).toEqual(['ta_T_a_s1']);
    expect(end.programCancel[0].left).toBe(false);
    expect(end.create).toHaveLength(0);
  });
});

describe('equipo: ciclos', () => {
  const w = { id: 'w1', blocks: [{ id: 'b1', type: 'cycle', cycleId: 'c1' }] };
  const t = (occ, x = {}) => ({ groupId: 'g1', status: 'active', snaps: { w0: w }, sessions: { s0: { snap: 'w0', occ: { b1: occ } } }, ...x });
  it('la siguiente aparición es la del equipo, no la de cada uno', () => {
    expect(teamCycleUses([t(2), t(5, { status: 'cancelled' }), t(8, { groupId: 'g2' })], 'g1', 'c1', [9, 9])).toBe(3);
  });
  it('sin asignaciones de equipo, la más repetida entre sus deportistas', () => {
    expect(teamCycleUses([], 'g1', 'c1', [4, 4, 0])).toBe(4);
    expect(teamCycleUses([], 'g1', 'c1')).toBe(0);
  });
});
