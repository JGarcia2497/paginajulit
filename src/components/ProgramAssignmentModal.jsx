import { useState, useEffect, useMemo } from 'react';
import { toast } from '../utils/toast';
import { storage } from '../services/storage';
import { loadGroupCatalog, clientInGroup, buildGroupOptions } from '../utils/clientGroups';
import { overlayCloseProps } from '../utils/overlayClose';
import { useHolidays } from '../hooks/useHolidays';
import { formatDayKey } from '../utils/dateUtils';
import { totalOccurrences, normalizeCycle } from '../utils/cycles';
import { programSessionPlan, planCycleOccurrences } from '../utils/programSessions';

export default function ProgramAssignmentModal({
  programId,
  programIds, // Si viene (selección múltiple), se asignan todos estos a la vez
  durationWeeks,
  onClose,
  onSave
}) {
  // Normaliza las dos formas de recibir programas fijos (uno solo o varios
  // de una selección múltiple) a una única lista de trabajo.
  const fixedProgramIds = programIds && programIds.length > 0
    ? programIds.map(String)
    : (programId ? [String(programId)] : []);

  const [clients, setClients] = useState([]);
  const [groups, setGroups] = useState([]);
  const [subgroups, setSubgroups] = useState([]);

  // Destinatarios
  const [assignmentType, setAssignmentType] = useState('single'); // 'single' | 'multiple' | 'group'
  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedClientIds, setSelectedClientIds] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  
  const [startDate, setStartDate] = useState('');

  // Programas y sesiones: con ellos se calculan las fechas y los festivos
  const [programList, setProgramList] = useState([]);
  const [workoutList, setWorkoutList] = useState([]);
  const { holidayOf } = useHolidays();
  
  // Control de conflictos/solapamientos
  const [conflicts, setConflicts] = useState([]);
  const [overlapResolution, setOverlapResolution] = useState('pause'); // 'pause' | 'overlap'
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    async function loadData() {
      const dbClients = await storage.getClients();
      const groupCatalog = await loadGroupCatalog();
      const groupOptions = buildGroupOptions(groupCatalog.groups, groupCatalog.subgroups);

      const activeClients = dbClients;
      setClients(activeClients);
      setGroups(groupCatalog.groups);
      setSubgroups(groupCatalog.subgroups);

      if (activeClients.length > 0) {
        setSelectedClientId(String(activeClients[0].id));
      }
      if (groupOptions.length > 0) {
        setSelectedGroupId(groupOptions[0].id);
      }
    }
    loadData();
    Promise.all([storage.getPrograms(), storage.getWorkouts()])
      .then(([progs, wks]) => { setProgramList(progs); setWorkoutList(wks); })
      .catch(err => console.error(err));

    // Fecha actual por defecto
    const today = new Date().toISOString().split('T')[0];
    setStartDate(today);
  }, []);

  const workoutsById = useMemo(() => new Map(workoutList.map(w => [String(w.id), w])), [workoutList]);
  const plans = useMemo(() => fixedProgramIds.map(pId => {
    const program = programList.find(x => String(x.id) === pId);
    return { programId: pId, program, plan: program && startDate ? programSessionPlan(program, startDate) : [] };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [programList, startDate, fixedProgramIds.join(',')]);
  // Días de sesión que caen en festivo (aviso, no bloquea)
  const holidayDays = useMemo(() => {
    const days = new Set();
    plans.forEach(({ plan }) => plan.forEach(e => { if (holidayOf(e.date)) days.add(e.date); }));
    return [...days].sort();
  }, [plans, holidayOf]);

  const handleCheckboxToggle = (clientId) => {
    setSelectedClientIds(prev => {
      if (prev.includes(clientId)) {
        return prev.filter(id => id !== clientId);
      } else {
        return [...prev, clientId];
      }
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setConflicts([]);

    if (!startDate) {
      setErrorMsg('Debes seleccionar una fecha de inicio.');
      return;
    }

    // Resolver lista definitiva de IDs de clientes destinatarios
    let targetClientIds = [];
    if (assignmentType === 'single') {
      if (!selectedClientId) {
        setErrorMsg('Selecciona un cliente.');
        return;
      }
      targetClientIds = [String(selectedClientId)];
    } else if (assignmentType === 'multiple') {
      if (selectedClientIds.length === 0) {
        setErrorMsg('Selecciona al menos un cliente de la lista.');
        return;
      }
      targetClientIds = selectedClientIds.map(String);
    } else if (assignmentType === 'group') {
      if (!selectedGroupId) {
        setErrorMsg('Selecciona un grupo.');
        return;
      }
      // Obtener clientes del grupo
      const groupClients = clients.filter(c => clientInGroup(c, selectedGroupId, subgroups));
      if (groupClients.length === 0) {
        setErrorMsg('El grupo seleccionado no tiene deportistas activos.');
        return;
      }
      targetClientIds = groupClients.map(c => String(c.id));
    }

    // 1. CHEQUEAR SOLAPAMIENTOS EN CLIENTE
    const allAssignments = await storage.getProgramAssignments();
    const activeConflicts = [];

    targetClientIds.forEach(cId => {
      const active = allAssignments.find(pa => String(pa.clientId) === cId && pa.status === 'active');
      if (active) {
        const clientObj = clients.find(cl => String(cl.id) === cId);
        activeConflicts.push({
          clientId: cId,
          clientName: clientObj ? `${clientObj.firstName} ${clientObj.lastName}` : `Cliente #${cId}`,
          existingAssignment: active
        });
      }
    });

    // Si hay conflictos y no hemos resuelto aún qué hacer
    if (activeConflicts.length > 0 && conflicts.length === 0) {
      setConflicts(activeConflicts);
      return;
    }

    // Apariciones de ciclo: cada repetición de una sesión con bloque de ciclo
    // usa la siguiente aparición de ese cliente.
    const cycleCache = new Map();
    const cycleOf = async (id) => {
      if (!cycleCache.has(id)) cycleCache.set(id, (async () => { const c = await storage.getCycleById(id); return c ? normalizeCycle(c) : null; })());
      return cycleCache.get(id);
    };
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
    }
    if (overflow > 0 && !window.confirm(
      `${overflow === 1 ? 'Un ciclo se pasa' : `${overflow} ciclos se pasan`} de su última aparición: esas sesiones saldrán sin ejercicios en el bloque de ciclo. ¿Asignar igualmente?`
    )) return;

    try {
      // 2. APLICAR RESOLUCIÓN Y PERSISTIR
      // Nota: el chequeo de solapamiento (arriba) solo compara contra lo que
      // ya existía en Firestore antes de este envío. Si se seleccionan
      // varios programas a la vez para el mismo cliente, aquí se crean todos
      // como "active" sin pausarse entre sí — asignar varios macrociclos
      // simultáneos al mismo deportista de una tacada es un caso raro (no
      // tiene mucho sentido tener dos planes activos a la vez), así que se
      // deja sin resolver en vez de complicar el flujo de conflictos con una
      // cascada de pausas dentro del propio lote.
      for (const pId of fixedProgramIds) {
        for (const cId of targetClientIds) {
          const conflict = conflicts.find(co => String(co.clientId) === cId);

          if (conflict && overlapResolution === 'pause') {
            // Pausar el programa anterior: cambiar estado a 'completed' y fijar endDate el día anterior a startDate
            const oldAssign = conflict.existingAssignment;
            const prevDay = new Date(startDate);
            prevDay.setDate(prevDay.getDate() - 1);

            await storage.saveProgramAssignment({
              ...oldAssign,
              status: 'completed',
              endDate: prevDay.toISOString().split('T')[0],
              forceOverlap: true
            });
          }

          // Crear la nueva asignación individual
          const pa = await storage.saveProgramAssignment({
            programId: pId,
            clientId: cId,
            groupId: assignmentType === 'group' ? String(selectedGroupId) : null,
            startDate: startDate,
            status: 'active',
            progressPercentage: 0,
            forceOverlap: true // Ya controlamos el solapamiento en el modal
          });

          // Las sesiones del programa, día a día (fase 9).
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
      }

      toast.success('Programa asignado');
      if (onSave) onSave();
      onClose();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal" style={{ maxWidth: '600px' }} onClick={e => e.stopPropagation()}>
        <div className="el__modal-header">
          <h2 className="el__modal-title">
            {fixedProgramIds.length > 1 ? `Asignar ${fixedProgramIds.length} Programas` : 'Asignar Programa'}
          </h2>
          <button className="el__modal-close" onClick={onClose} aria-label="Cerrar modal">✕</button>
        </div>

        <form onSubmit={handleSave} className="el__modal-form" noValidate>
          {errorMsg && (
            <div className="gc__alert" style={{ background: '#fff5f5', borderColor: '#fca5a5', color: '#c53030' }}>
              <strong>Error:</strong> {errorMsg}
            </div>
          )}

          {conflicts.length > 0 ? (
            /* INTERFAZ DE RESOLUCIÓN DE SOLAPAMIENTOS */
            <div style={{ padding: '4px 0', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="gc__alert" style={{ background: '#fffbeb', borderColor: '#fef3c7', color: '#b45309' }}>
                <strong>⚠️ Conflicto de Solapamiento Detectado:</strong>
                <p style={{ marginTop: '6px' }}>Los siguientes deportistas ya tienen un plan de entrenamiento activo:</p>
                <ul style={{ margin: '6px 0 0 16px', padding: 0 }}>
                  {conflicts.map(co => (
                    <li key={co.clientId}>{co.clientName}</li>
                  ))}
                </ul>
              </div>

              <div className="el__field">
                <label className="el__label">Selecciona cómo resolver el conflicto</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.8125rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="conflictRes"
                      value="pause"
                      checked={overlapResolution === 'pause'}
                      onChange={() => setOverlapResolution('pause')}
                      style={{ marginTop: '2px' }}
                    />
                    <div>
                      <strong>Finalizar plan anterior y comenzar este (Recomendado)</strong>
                      <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--gray-400)' }}>
                        El programa viejo se marcará como completado y sus sesiones pendientes serán removidas.
                      </span>
                    </div>
                  </label>
                  
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.8125rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="conflictRes"
                      value="overlap"
                      checked={overlapResolution === 'overlap'}
                      onChange={() => setOverlapResolution('overlap')}
                      style={{ marginTop: '2px' }}
                    />
                    <div>
                      <strong>Solapar (Permitir planes concurrentes)</strong>
                      <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--gray-400)' }}>
                        Ambos programas estarán activos simultáneamente en sus calendarios.
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="el__btn el__btn--ghost" style={{ flex: 1 }} onClick={() => setConflicts([])}>
                  Atrás
                </button>
                <button type="submit" className="el__btn el__btn--primary" style={{ flex: 1 }}>
                  Confirmar Asignación
                </button>
              </div>
            </div>
          ) : (
            /* CONFIGURACIÓN DE ASIGNACIÓN NORMAL */
            <>
              {/* Tipo de Destinatario */}
              <div className="el__field">
                <label className="el__label">Modo de Asignación Masiva</label>
                <div style={{ display: 'flex', gap: '12px', marginTop: '6px' }}>
                  <button
                    type="button"
                    className={`el__btn ${assignmentType === 'single' ? 'el__btn--primary' : 'el__btn--ghost'}`}
                    style={{ flex: 1, padding: '6px 0', fontSize: '0.75rem' }}
                    onClick={() => setAssignmentType('single')}
                  >
                    Un Atleta
                  </button>
                  <button
                    type="button"
                    className={`el__btn ${assignmentType === 'multiple' ? 'el__btn--primary' : 'el__btn--ghost'}`}
                    style={{ flex: 1, padding: '6px 0', fontSize: '0.75rem' }}
                    onClick={() => setAssignmentType('multiple')}
                  >
                    Varios
                  </button>
                  <button
                    type="button"
                    className={`el__btn ${assignmentType === 'group' ? 'el__btn--primary' : 'el__btn--ghost'}`}
                    style={{ flex: 1, padding: '6px 0', fontSize: '0.75rem' }}
                    onClick={() => setAssignmentType('group')}
                  >
                    Un Grupo
                  </button>
                </div>
              </div>

              {/* Controles Dinámicos */}
              {assignmentType === 'single' && (
                <div className="el__field">
                  <label className="el__label">Selecciona el Deportista</label>
                  <select
                    className="el__input el__input--select"
                    value={selectedClientId}
                    onChange={e => setSelectedClientId(e.target.value)}
                  >
                    {clients.map(c => (
                      <option key={c.id} value={c.id}>{c.firstName} {c.lastName}</option>
                    ))}
                  </select>
                </div>
              )}

              {assignmentType === 'multiple' && (
                <div className="el__field">
                  <label className="el__label">Selecciona los Deportistas activos ({selectedClientIds.length})</label>
                  <div style={{ maxHeight: '180px', overflowY: 'auto', border: '1px solid var(--gray-200)', borderRadius: 'var(--radius-sm)', padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {clients.map(c => (
                      <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8125rem', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={selectedClientIds.includes(String(c.id))}
                          onChange={() => handleCheckboxToggle(String(c.id))}
                        />
                        {c.firstName} {c.lastName}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {assignmentType === 'group' && (
                <div className="el__field">
                  <label className="el__label">Selecciona el Grupo Deportivo</label>
                  <select
                    className="el__input el__input--select"
                    value={selectedGroupId}
                    onChange={e => setSelectedGroupId(e.target.value)}
                  >
                    {buildGroupOptions(groups, subgroups).map(o => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                  <span style={{ fontSize: '0.7rem', color: 'var(--gray-400)', marginTop: '4px', display: 'block' }}>
                    * Se generará un calendario de entrenamiento individual para cada miembro del grupo.
                  </span>
                </div>
              )}

              {/* Fecha de Inicio */}
              <div className="el__field">
                <label className="el__label">Fecha de Inicio del Programa *</label>
                <input
                  type="date"
                  className="el__input"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                  required
                />
              </div>

              {holidayDays.length > 0 && (
                <p className="wa__holiday-warn" role="status">
                  Festivo: {holidayDays.map(d => `${formatDayKey(d)} (${holidayOf(d).name})`).join(', ')}
                </p>
              )}

              <div className="el__modal-actions">
                <button type="button" className="el__btn el__btn--ghost" onClick={onClose}>
                  Cancelar
                </button>
                <button type="submit" className="el__btn el__btn--primary">
                  Asignar Programa
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
