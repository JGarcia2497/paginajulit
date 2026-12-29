import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Users, X } from 'lucide-react';
import { toast } from '../utils/toast';
import { storage } from '../services/storage';
import { loadGroupCatalog, buildGroupOptions, groupDisplayName } from '../utils/clientGroups';
import { overlayCloseProps } from '../utils/overlayClose';
import { createFocusTrap } from '../utils/focusTrap';
import { useHolidays } from '../hooks/useHolidays';
import { toDateKey, formatDayKey } from '../utils/dateUtils';
import { totalOccurrences, normalizeCycle } from '../utils/cycles';
import { programSessionPlan, planCycleOccurrences, mondayOf } from '../utils/programSessions';
import FilterSelect from './ui/FilterSelect';
import DayPicker from './assign/DayPicker';
import { isActiveClient } from './today/planning';
import { assignToTeam, cancelTeam, membersOf } from '../services/teamSync';
import { teamCycleUses } from '../utils/teamPlan';
import TeamNote from './assign/TeamNote';
import './assign/WorkoutAssignmentModal.css';
import './ProgramAssign.css';
import './ProgramCancel.css';

const fullName = (c) => `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Sin nombre';
const initials = (c) => `${(c.firstName || '').charAt(0)}${(c.lastName || '').charAt(0)}`.toUpperCase() || '?';

/* Ventana "Asignar programa" (misma ventana ancha que Asignar sesión):
   izquierda, qué programa(s) y para quién (varios clientes y equipos a la vez,
   con chips; quien entre después en el equipo también lo recibe); derecha, la fecha de inicio en el
   mini calendario con festivos. Al asignar se crean las sesiones del programa
   día a día; cada repetición de una sesión con ciclo usa la siguiente
   aparición del cliente. */
export default function ProgramAssignmentModal({ programId, programIds, initialClientId = null, onClose, onSave }) {
  const fixedProgramIds = useMemo(() => (
    programIds && programIds.length > 0 ? programIds.map(String) : (programId ? [String(programId)] : [])
  ), [programId, programIds]);
  const todayKey = toDateKey(new Date());

  const [clients, setClients] = useState([]);
  const [groups, setGroups] = useState([]);
  const [subgroups, setSubgroups] = useState([]);
  const [programList, setProgramList] = useState([]);
  const [workoutList, setWorkoutList] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const [clientIds, setClientIds] = useState(initialClientId ? [String(initialClientId)] : []); // chips
  const [teamIds, setTeamIds] = useState([]); // grupos elegidos como equipo
  const [startDate, setStartDate] = useState(todayKey);
  const [conflicts, setConflicts] = useState([]);
  const [overlapResolution, setOverlapResolution] = useState('pause'); // 'pause' | 'overlap'
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const modalRef = useRef(null);
  const { holidayOf } = useHolidays();

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [cls, catalog, progs, wks] = await Promise.all([storage.getClients(), loadGroupCatalog(), storage.getPrograms(), storage.getWorkouts()]);
        if (!alive) return;
        setClients(cls);
        setGroups(catalog.groups);
        setSubgroups(catalog.subgroups);
        setProgramList(progs);
        setWorkoutList(wks);
      } catch (err) {
        console.error(err);
        if (alive) setErrorMsg('No se pudieron cargar los datos.');
      } finally {
        if (alive) setLoaded(true);
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!modalRef.current) return undefined;
    return createFocusTrap(modalRef.current, document.activeElement);
  }, []);

  const clientById = useMemo(() => new Map(clients.map(c => [String(c.id), c])), [clients]);
  const clientOptions = useMemo(() => clients
    .filter(c => isActiveClient(c) && !clientIds.includes(String(c.id)))
    .map(c => ({ value: String(c.id), label: fullName(c), initials: initials(c) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es')), [clients, clientIds]);
  const teamName = (id) => groupDisplayName(id, groups, subgroups) || 'Equipo';
  const groupOptions = useMemo(() => buildGroupOptions(groups, subgroups).filter(o => !teamIds.includes(o.id)).map(o => ({
    value: o.id,
    label: o.isSubgroup ? groupDisplayName(o.id, groups, subgroups) : o.name,
    count: membersOf(o.id, clients, { groups, subgroups }).length,
  })), [groups, subgroups, clients, teamIds]);

  const addClient = (id) => { if (id) setClientIds(prev => (prev.includes(String(id)) ? prev : [...prev, String(id)])); };
  const addTeam = (id) => { if (id) setTeamIds(prev => (prev.includes(String(id)) ? prev : [...prev, String(id)])); };
  const removeTeam = (id) => setTeamIds(prev => prev.filter(x => x !== id));
  const removeClient = (id) => setClientIds(prev => prev.filter(x => x !== id));

  const workoutsById = useMemo(() => new Map(workoutList.map(w => [String(w.id), w])), [workoutList]);
  const plans = useMemo(() => fixedProgramIds.map(pId => {
    const program = programList.find(x => String(x.id) === pId);
    return { programId: pId, program, plan: program && startDate ? programSessionPlan(program, startDate) : [] };
  }), [programList, startDate, fixedProgramIds]);

  // Días de sesión que caen en festivo (aviso, no bloquea)
  const holidayDays = useMemo(() => {
    const days = new Set();
    plans.forEach(({ plan }) => plan.forEach(e => { if (holidayOf(e.date)) days.add(e.date); }));
    return [...days].sort();
  }, [plans, holidayOf]);

  const sessionsPerClient = plans.reduce((n, p) => n + p.plan.length, 0);
  const onToggleDay = useCallback((key) => setStartDate(key), []);
  const startsMidWeek = startDate && mondayOf(startDate) !== startDate;

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!startDate) { setErrorMsg('Elige el día de inicio.'); return; }
    if (clientIds.length + teamIds.length === 0) { setErrorMsg('Elige al menos un cliente o un equipo.'); return; }
    if (teamIds.length > 0) {
      const empty = plans.find(({ plan }) => !plan.some(en => workoutsById.has(String(en.workoutId))));
      if (empty) { setErrorMsg(`«${empty.program?.name || 'Programa'}» no tiene sesiones desde ese día: no se puede asignar a un equipo.`); return; }
    }
    const memberIds = new Map(teamIds.map(id => [id, membersOf(id, clients, { groups, subgroups }).map(c => String(c.id))]));
    const inTeams = new Set([...memberIds.values()].flat());
    // Quien ya lo recibe por su equipo no lo recibe otra vez suelto.
    const targetClientIds = clientIds.filter(id => !inTeams.has(id));
    setSaving(true);
    try {
      // 1. Solapamientos: clientes que ya tienen un programa activo
      const allAssignments = await storage.getProgramAssignments();
      const activeConflicts = [];
      [...new Set([...targetClientIds, ...inTeams])].forEach(cId => {
        const active = allAssignments.filter(pa => String(pa.clientId) === cId && pa.status === 'active');
        if (active.length > 0) activeConflicts.push({ clientId: cId, clientName: fullName(clientById.get(cId) || {}), active });
      });
      if (activeConflicts.length > 0 && conflicts.length === 0) {
        setConflicts(activeConflicts);
        setSaving(false);
        return;
      }

      // 2. Apariciones de ciclo: cada repetición usa la siguiente del cliente
      const cycleCache = new Map();
      const cycleOf = async (id) => {
        if (!cycleCache.has(id)) cycleCache.set(id, (async () => { const c = await storage.getCycleById(id); return c ? normalizeCycle(c) : null; })());
        return cycleCache.get(id);
      };
      const teamAssignments = teamIds.length > 0 ? await storage.getTeamAssignments() : [];
      const sessionsByPair = new Map();
      let overflow = 0;
      for (const { programId: pId, plan } of plans) {
        const cycleIds = [...new Set(plan.flatMap(en => (workoutsById.get(en.workoutId)?.blocks || []).filter(b => b.type === 'cycle' && b.cycleId).map(b => String(b.cycleId))))];
        for (const cId of targetClientIds) {
          const uses = {};
          for (const id of cycleIds) uses[id] = await storage.countClientCycleUses(cId, id);
          const { occurrences, lastByCycle } = planCycleOccurrences(plan, workoutsById, uses);
          sessionsByPair.set(`${pId}|${cId}`, { plan, occurrences });
          for (const id of Object.keys(lastByCycle)) {
            const cyc = await cycleOf(id);
            if (cyc && lastByCycle[id] >= totalOccurrences(cyc)) overflow += 1;
          }
        }
        // En un equipo, la misma aparición para todos.
        for (const [gId, members] of memberIds) {
          const uses = {};
          for (const id of cycleIds) uses[id] = teamCycleUses(teamAssignments, gId, id, await Promise.all(members.map(m => storage.countClientCycleUses(m, id))));
          const { occurrences, lastByCycle } = planCycleOccurrences(plan, workoutsById, uses);
          sessionsByPair.set(`${pId}|team|${gId}`, { plan, occurrences });
          for (const id of Object.keys(lastByCycle)) {
            const cyc = await cycleOf(id);
            if (cyc && lastByCycle[id] >= totalOccurrences(cyc)) overflow += 1;
          }
        }
      }
      if (overflow > 0 && !window.confirm(
        `${overflow === 1 ? 'Un ciclo se pasa' : `${overflow} ciclos se pasan`} de su última aparición: esas sesiones saldrán sin ejercicios en el bloque de ciclo. ¿Asignar igualmente?`
      )) { setSaving(false); return; }

      // 3. Aplicar la resolución y guardar. El plan anterior se cancela y sus
      // sesiones aún no hechas se quitan; si era de este mismo equipo, a todos.
      if (conflicts.length > 0 && overlapResolution === 'pause') {
        const oldTeams = teamAssignments.filter(t => t.kind === 'program' && t.status === 'active' && teamIds.includes(String(t.groupId)));
        for (const t of oldTeams) await cancelTeam(t.id);
        const rest = conflicts.flatMap(co => co.active).filter(pa => !oldTeams.some(t => t.id === pa.teamAssignmentId));
        if (rest.length > 0) await storage.cancelProgramAssignments(rest, { removePending: true });
      }
      let complete = true;
      for (const pId of fixedProgramIds) {
        for (const cId of targetClientIds) {
          const pa = await storage.saveProgramAssignment({
            programId: pId,
            clientId: cId,
            groupId: null,
            startDate,
            status: 'active',
            progressPercentage: 0,
            forceOverlap: true // Ya controlamos el solapamiento en la ventana
          });
          const sessions = sessionsByPair.get(`${pId}|${cId}`);
          for (let i = 0; i < (sessions?.plan.length || 0); i++) {
            const entry = sessions.plan[i];
            const cycleOccurrences = sessions.occurrences[i];
            await storage.saveWorkoutAssignment({
              workoutId: entry.workoutId,
              clientId: cId,
              scheduledAt: entry.date,
              status: 'pending',
              programAssignmentId: pa.id,
              ...(Object.keys(cycleOccurrences).length > 0 ? { cycleOccurrences } : {})
            });
          }
        }
        const program = plans.find(p => p.programId === pId)?.program;
        for (const gId of teamIds) {
          const { plan, occurrences } = sessionsByPair.get(`${pId}|team|${gId}`);
          const res = await assignToTeam({
            groupId: gId, kind: 'program', programId: pId, startDate, name: program?.name || 'Programa', workouts: workoutList,
            entries: plan.map((en, i) => ({ workoutId: en.workoutId, date: en.date, occ: occurrences[i] })),
          });
          complete = complete && res.complete;
        }
      }

      if (!complete) toast.info('Guardado para el equipo. Lo que falte por repartir se completará al volver a abrir la web.');
      else toast.success(fixedProgramIds.length > 1 ? 'Programas asignados' : 'Programa asignado');
      onSave?.();
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'No se pudo asignar el programa.');
      setSaving(false);
    }
  };

  const targets = [
    ...(teamIds.length ? [`${teamIds.length} equipo${teamIds.length === 1 ? '' : 's'}`] : []),
    ...(clientIds.length ? [`${clientIds.length} cliente${clientIds.length === 1 ? '' : 's'}`] : []),
  ];
  const assignLabel = targets.length ? `Asignar a ${targets.join(' y ')}` : 'Asignar';

  const optRender = (o) => (
    <span className="wa__opt wa__opt--client">
      <span className="wa__avatar" aria-hidden="true">{o.initials}</span>
      <span className="wa__opt-name">{o.label}</span>
    </span>
  );

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="pa-title" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal modal--wide wa" onClick={e => e.stopPropagation()} ref={modalRef}>
        <div className="wa__header">
          <h2 id="pa-title" className="wa__title">{fixedProgramIds.length > 1 ? `Asignar ${fixedProgramIds.length} programas` : 'Asignar programa'}</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar">
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="wa__form" noValidate>
          {conflicts.length > 0 ? (
            <div className="wa__body pa__conflict">
              <section className="wa__col pa__conflict-col">
                <h3 className="wa__label">Ya tienen un programa activo</h3>
                <ul className="pa__list">
                  {conflicts.map(co => <li key={co.clientId} className="pa__row">{co.clientName}</li>)}
                </ul>
                <div className="pcm__opts" role="radiogroup" aria-label="Cómo resolverlo">
                  <label className={`pcm__opt ${overlapResolution === 'pause' ? 'pcm__opt--on' : ''}`}>
                    <input type="radio" name="conflictRes" checked={overlapResolution === 'pause'} onChange={() => setOverlapResolution('pause')} />
                    <span><strong>Cancelar el plan anterior y empezar este</strong><em>Del plan anterior se quitan las sesiones aún no hechas; las hechas se conservan.</em></span>
                  </label>
                  <label className={`pcm__opt ${overlapResolution === 'overlap' ? 'pcm__opt--on' : ''}`}>
                    <input type="radio" name="conflictRes" checked={overlapResolution === 'overlap'} onChange={() => setOverlapResolution('overlap')} />
                    <span><strong>Dejar los dos activos</strong><em>Los dos programas siguen en sus calendarios a la vez.</em></span>
                  </label>
                </div>
              </section>
            </div>
          ) : (
            <div className="wa__body">
              <section className="wa__col" aria-labelledby="pa-prog">
                <h3 id="pa-prog" className="wa__label">{fixedProgramIds.length > 1 ? `Programas (${fixedProgramIds.length})` : 'Programa'}</h3>
                <ul className="pa__list">
                  {plans.map(({ programId: pId, program, plan }) => (
                    <li key={pId} className="pa__row pa__row--prog">
                      <span className="pa__prog-name">{program?.name || (loaded ? 'Programa eliminado' : '…')}</span>
                      <span className="pa__muted">{program?.durationWeeks || 0} sem. · {plan.length} sesion{plan.length === 1 ? '' : 'es'}</span>
                    </li>
                  ))}
                </ul>

                <h3 className="wa__label wa__label--days">Para</h3>
                <FilterSelect
                  className="fsel--field wa__fsel"
                  value={null}
                  onChange={addClient}
                  options={clientOptions}
                  placeholder={loaded ? 'Añadir un cliente…' : 'Cargando…'}
                  ariaLabel="Añadir cliente"
                  searchPlaceholder="Buscar cliente…"
                  clearable={false}
                  renderOption={optRender}
                />
                {groupOptions.length > 0 && (
                  <FilterSelect
                    className="fsel--field wa__fsel"
                    value={null}
                    onChange={addTeam}
                    options={groupOptions}
                    placeholder="Añadir un equipo…"
                    ariaLabel="Añadir equipo"
                    searchPlaceholder="Buscar grupo…"
                    clearable={false}
                    renderOption={(o) => (
                      <span className="wa__opt wa__opt--client">
                        <span className="wa__opt-name">{o.label}</span>
                        <span className="wa__opt-count">{o.count} {o.count === 1 ? 'cliente' : 'clientes'}</span>
                      </span>
                    )}
                  />
                )}
                {teamIds.length > 0 && <TeamNote />}
                {clientIds.length + teamIds.length > 0 && (
                  <ul className="pa__chips" aria-label="Elegidos">
                    {teamIds.map(id => (
                      <li key={id} className="pa__chip">
                        <span className="wa__avatar" aria-hidden="true"><Users size={12} strokeWidth={2.25} /></span>
                        <span className="pa__chip-name">{teamName(id)}</span>
                        <button type="button" className="pa__chip-x" onClick={() => removeTeam(id)} aria-label={`Quitar ${teamName(id)}`}>
                          <X size={12} strokeWidth={2.25} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                    {clientIds.map(id => (
                      <li key={id} className="pa__chip">
                        <span className="wa__avatar" aria-hidden="true">{initials(clientById.get(id) || {})}</span>
                        <span className="pa__chip-name">{fullName(clientById.get(id) || {})}</span>
                        <button type="button" className="pa__chip-x" onClick={() => removeClient(id)} aria-label={`Quitar a ${fullName(clientById.get(id) || {})}`}>
                          <X size={12} strokeWidth={2.25} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                    <li><button type="button" className="pa__clear" onClick={() => { setClientIds([]); setTeamIds([]); }}>Quitar todos</button></li>
                  </ul>
                )}
              </section>

              <section className="wa__col" aria-labelledby="pa-start">
                <h3 id="pa-start" className="wa__label">Día de inicio</h3>
                <DayPicker
                  selected={new Set(startDate ? [startDate] : [])}
                  onToggle={onToggleDay}
                  todayKey={todayKey}
                  busy={null}
                  holidayOf={holidayOf}
                  initialMonth={startDate || todayKey}
                />
                <p className="wa__summary">
                  {startDate ? `Empieza ${formatDayKey(startDate)}` : 'Elige el día de inicio'}
                  {startDate && sessionsPerClient > 0 && ` · ${sessionsPerClient} sesion${sessionsPerClient === 1 ? '' : 'es'} por cliente`}
                  {startsMidWeek && ' · la semana 1 cuenta desde su lunes; los días anteriores al inicio se saltan'}
                </p>
                {holidayDays.length > 0 && (
                  <p className="wa__holiday-warn" role="status">
                    Festivo: {holidayDays.map(d => `${formatDayKey(d)} (${holidayOf(d).name})`).join(', ')}
                  </p>
                )}
              </section>
            </div>
          )}

          <div className="wa__foot">
            {errorMsg && <p className="wa__error" role="alert">{errorMsg}</p>}
            {conflicts.length > 0
              ? <button type="button" className="el__btn el__btn--ghost" onClick={() => setConflicts([])}>Atrás</button>
              : <button type="button" className="el__btn el__btn--ghost" onClick={onClose}>Cancelar</button>}
            <button type="submit" className="el__btn el__btn--primary" disabled={saving || !loaded}>
              {saving ? 'Asignando…' : conflicts.length > 0 ? 'Confirmar asignación' : assignLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
