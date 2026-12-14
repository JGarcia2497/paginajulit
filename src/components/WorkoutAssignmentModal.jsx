import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { toast } from '../utils/toast';
import { storage } from '../services/storage';
import { createFocusTrap } from '../utils/focusTrap';
import { overlayCloseProps } from '../utils/overlayClose';
import { toDateKey } from '../utils/dateUtils';
import { loadGroupCatalog, clientInGroup, buildGroupOptions, groupDisplayName, getTagIds } from '../utils/clientGroups';
import { blockToneVars } from '../utils/blockTypes';
import { useHolidays } from '../hooks/useHolidays';
import FilterSelect from './ui/FilterSelect';
import DayPicker from './assign/DayPicker';
import { WEEKDAYS_SHORT, parseKey, addDaysKey } from './today/todayUtils';
import { isActiveClient } from './today/planning';
import './assign/WorkoutAssignmentModal.css';

const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MAX_WEEKS = 12;

const fullName = (c) => `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'Sin nombre';
const initials = (c) => `${(c.firstName || '').charAt(0)}${(c.lastName || '').charAt(0)}`.toUpperCase() || '?';

// "lun 14" (y el mes si los días son de meses distintos: "lun 14 dic").
function dayLabel(key, withMonth) {
  const d = parseKey(key);
  const wd = WEEKDAYS_SHORT[(d.getDay() + 6) % 7].toLowerCase();
  return `${wd} ${d.getDate()}${withMonth ? ` ${MONTHS_SHORT[d.getMonth()]}` : ''}`;
}

/* Ventana "Asignar sesión" (Hoy, Agenda, Entrenamientos, ficha del cliente).
   Izquierda: qué sesión, con su vista previa. Derecha: para quién (cliente o
   grupo) y qué días (mini calendario, con opción de repetir cada semana).
   Crea una asignación por cada sesión × cliente × día; las que ya existen
   no se tocan.
   - workoutId / workoutIds: sesión ya elegida (una) o varias de una
     selección múltiple de Entrenamientos.
   - clientId: cliente ya elegido (se puede cambiar).
   - initialDate: día ya marcado (AAAA-MM-DD). */
export default function WorkoutAssignmentModal({ workoutId, workoutIds, clientId, initialDate, onClose, onSave }) {
  const fixedIds = useMemo(() => (
    workoutIds && workoutIds.length > 0 ? workoutIds.map(String) : (workoutId ? [String(workoutId)] : [])
  ), [workoutId, workoutIds]);
  const multiFixed = fixedIds.length > 1;
  const todayKey = toDateKey(new Date());

  const [clients, setClients] = useState([]);
  const [groups, setGroups] = useState([]);
  const [subgroups, setSubgroups] = useState([]);
  const [workouts, setWorkouts] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const [workoutSel, setWorkoutSel] = useState(fixedIds.length === 1 ? fixedIds[0] : null);
  const [targetType, setTargetType] = useState('client');
  const [targetId, setTargetId] = useState(clientId ? String(clientId) : null);
  const [days, setDays] = useState(() => new Set(initialDate ? [initialDate] : []));
  const [repeat, setRepeat] = useState(false);
  const [weeks, setWeeks] = useState(4);
  const [busy, setBusy] = useState(new Set());
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const modalRef = useRef(null);
  const rangeRef = useRef(null);
  const rangeCache = useRef(new Map());
  const { holidayOf } = useHolidays();

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [cls, catalog, wks] = await Promise.all([storage.getClients(), loadGroupCatalog(), storage.getWorkouts()]);
        if (!alive) return;
        setClients(cls);
        setGroups(catalog.groups);
        setSubgroups(catalog.subgroups);
        setWorkouts([...wks].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es')));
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

  // ── Opciones de los desplegables ──
  const clientName = useCallback((id) => {
    const c = clients.find(x => String(x.id) === String(id));
    return c ? fullName(c) : null;
  }, [clients]);

  const workoutOptions = useMemo(() => workouts.map(w => {
    const t = getTagIds(w);
    const tags = [
      ...t.groupIds.map(id => groupDisplayName(id, groups, subgroups)),
      ...t.subgroupIds.map(id => groupDisplayName(id, groups, subgroups)),
      ...t.clientIds.map(clientName),
    ].filter(Boolean);
    return { value: String(w.id), label: w.name || 'Sin nombre', tags, search: tags.join(' ') };
  }), [workouts, groups, subgroups, clientName]);

  const clientOptions = useMemo(() => clients
    .filter(c => isActiveClient(c) || String(c.id) === String(targetId))
    .map(c => ({ value: String(c.id), label: fullName(c), initials: initials(c) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es')), [clients, targetId]);

  const groupOptions = useMemo(() => buildGroupOptions(groups, subgroups).map(o => ({
    value: o.id,
    label: o.isSubgroup ? groupDisplayName(o.id, groups, subgroups) : o.name,
    count: clients.filter(c => isActiveClient(c) && clientInGroup(c, o.id, subgroups)).length,
  })), [groups, subgroups, clients]);

  const selectedWorkout = workouts.find(w => String(w.id) === String(workoutSel)) || null;
  const fixedWorkouts = multiFixed ? workouts.filter(w => fixedIds.includes(String(w.id))) : [];

  // ── Días en los que el cliente elegido ya tiene sesión (punto) ──
  const loadBusy = useCallback(async () => {
    const range = rangeRef.current;
    if (!range || targetType !== 'client' || !targetId) { setBusy(new Set()); return; }
    const key = `${range.from}|${range.to}`;
    try {
      let list = rangeCache.current.get(key);
      if (!list) {
        list = await storage.getWorkoutAssignmentsInRange(range.from, range.to);
        rangeCache.current.set(key, list);
      }
      if (rangeRef.current !== range) return;
      setBusy(new Set(list
        .filter(a => String(a.clientId) === String(targetId) && a.status !== 'cancelled')
        .map(a => (a.scheduledAt || '').split('T')[0])));
    } catch (err) {
      console.error(err);
    }
  }, [targetType, targetId]);

  useEffect(() => { loadBusy(); }, [loadBusy]);

  const onMonthChange = useCallback((from, to) => {
    rangeRef.current = { from, to };
    loadBusy();
  }, [loadBusy]);

  // ── Días finales (con la repetición semanal) y destinatarios ──
  const baseDays = useMemo(() => [...days].sort(), [days]);
  const allDays = useMemo(() => {
    if (!repeat) return baseDays;
    const out = new Set();
    baseDays.forEach(d => { for (let k = 0; k < weeks; k++) out.add(addDaysKey(d, 7 * k)); });
    return [...out].sort();
  }, [baseDays, repeat, weeks]);

  const targetClientIds = useMemo(() => {
    if (!targetId) return [];
    if (targetType === 'client') return [String(targetId)];
    return clients.filter(c => isActiveClient(c) && clientInGroup(c, targetId, subgroups)).map(c => String(c.id));
  }, [targetType, targetId, clients, subgroups]);

  const workoutIdsToAssign = multiFixed ? fixedIds : (workoutSel ? [String(workoutSel)] : []);
  const total = allDays.length * targetClientIds.length * workoutIdsToAssign.length;

  const summary = useMemo(() => {
    if (baseDays.length === 0) return '';
    const spanMonths = new Set(baseDays.map(d => d.slice(0, 7))).size > 1;
    const shown = baseDays.slice(0, 7).map(d => dayLabel(d, spanMonths)).join(', ') + (baseDays.length > 7 ? '…' : '');
    const n = total || allDays.length;
    const parts = [`${n} ${n === 1 ? 'sesión' : 'sesiones'}: ${shown}`];
    if (repeat && weeks > 1) parts.push(`cada semana, ${weeks} semanas`);
    if (workoutIdsToAssign.length > 1) parts.push(`${workoutIdsToAssign.length} sesiones elegidas`);
    if (targetType === 'group' && targetClientIds.length > 0) parts.push(`${targetClientIds.length} ${targetClientIds.length === 1 ? 'cliente' : 'clientes'}`);
    return parts.join(' · ');
  }, [baseDays, allDays, total, repeat, weeks, targetType, targetClientIds, workoutIdsToAssign.length]);

  const holidayDays = allDays.filter(d => holidayOf(d));

  const toggleDay = (d) => setDays(prev => {
    const next = new Set(prev);
    if (next.has(d)) next.delete(d); else next.add(d);
    return next;
  });

  const changeTargetType = (type) => {
    if (type === targetType) return;
    setTargetType(type);
    setTargetId(type === 'client' && clientId ? String(clientId) : null);
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setErrorMsg('');
    if (workoutIdsToAssign.length === 0) { setErrorMsg('Elige una sesión.'); return; }
    if (!targetId) { setErrorMsg(targetType === 'client' ? 'Elige un cliente.' : 'Elige un grupo.'); return; }
    if (targetClientIds.length === 0) { setErrorMsg('Este grupo no tiene clientes.'); return; }
    if (allDays.length === 0) { setErrorMsg('Elige al menos un día.'); return; }

    // Una asignación por cada sesión × cliente × día (fecha local AAAA-MM-DD).
    setSaving(true);
    const jobs = [];
    for (const wId of workoutIdsToAssign) {
      for (const cId of targetClientIds) {
        for (const date of allDays) {
          jobs.push(storage.saveWorkoutAssignment({ workoutId: String(wId), clientId: cId, scheduledAt: date, status: 'pending' }));
        }
      }
    }
    const results = await Promise.allSettled(jobs);
    setSaving(false);
    const failed = results.filter(r => r.status === 'rejected');
    const saved = results.filter(r => r.status === 'fulfilled').map(r => r.value);

    if (failed.length === results.length) {
      setErrorMsg(failed[0].reason?.message || 'No se pudo guardar la asignación.');
      return;
    }
    onSave?.(saved);
    if (failed.length > 0) {
      toast.error(`Se asignaron ${saved.length} de ${results.length}. Falló: ${failed[0].reason?.message || 'error desconocido'}.`);
    } else {
      toast.success(saved.length === 1 ? 'Sesión asignada' : `${saved.length} sesiones asignadas`);
    }
    onClose();
  };

  const blocks = selectedWorkout ? [...(selectedWorkout.blocks || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) : [];

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="wa-title" {...overlayCloseProps(() => onClose())}>
      <div className="el__modal modal--wide wa" onClick={e => e.stopPropagation()} ref={modalRef}>
        <div className="wa__header">
          <h2 id="wa-title" className="wa__title">Asignar sesión</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar">
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="wa__form" noValidate>
          <div className="wa__body">
            {/* ── Sesión ── */}
            <section className="wa__col" aria-labelledby="wa-session">
              <h3 id="wa-session" className="wa__label">{multiFixed ? `Sesiones (${fixedIds.length})` : 'Sesión'}</h3>
              {multiFixed ? (
                <ul className="wa__fixed-list">
                  {fixedWorkouts.map(w => <li key={w.id}>{w.name}</li>)}
                </ul>
              ) : (
                <FilterSelect
                  className="fsel--field wa__fsel"
                  value={workoutSel}
                  onChange={setWorkoutSel}
                  options={workoutOptions}
                  placeholder={loaded ? 'Elige una sesión' : 'Cargando…'}
                  ariaLabel="Sesión"
                  searchPlaceholder="Buscar sesión…"
                  clearable={false}
                  listHeight={320}
                  renderOption={(o) => (
                    <span className="wa__opt">
                      <span className="wa__opt-name">{o.label}</span>
                      {o.tags.length > 0 && <span className="wa__opt-tags">{o.tags.join(' · ')}</span>}
                    </span>
                  )}
                />
              )}

              {selectedWorkout && !multiFixed && (
                <div className="wa__preview" aria-label="Vista previa de la sesión">
                  <p className="wa__preview-meta">
                    {blocks.length} {blocks.length === 1 ? 'bloque' : 'bloques'}
                    {selectedWorkout.estimatedDurationMinutes ? ` · ${selectedWorkout.estimatedDurationMinutes} min` : ''}
                  </p>
                  {blocks.length > 0 && (
                    <ul className="wa__blocks">
                      {blocks.map(b => {
                        const n = (b.exercises || []).length;
                        return (
                          <li key={b.id || b.name} className="wa__block" style={blockToneVars(b.type)}>
                            <span className="block-bar" aria-hidden="true" />
                            <span className="wa__block-name">{b.name || 'Bloque'}</span>
                            <span className="wa__block-count">{n} {n === 1 ? 'ejercicio' : 'ejercicios'}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </section>

            {/* ── Para y Días ── */}
            <section className="wa__col" aria-labelledby="wa-target">
              <div className="wa__row">
                <h3 id="wa-target" className="wa__label">Para</h3>
                <div className="wa__seg" role="group" aria-label="Asignar a">
                  <button type="button" className={`wa__seg-btn ${targetType === 'client' ? 'wa__seg-btn--on' : ''}`} aria-pressed={targetType === 'client'} onClick={() => changeTargetType('client')}>Cliente</button>
                  <button type="button" className={`wa__seg-btn ${targetType === 'group' ? 'wa__seg-btn--on' : ''}`} aria-pressed={targetType === 'group'} onClick={() => changeTargetType('group')} disabled={groupOptions.length === 0}>Grupo</button>
                </div>
              </div>
              {targetType === 'client' ? (
                <FilterSelect
                  key="client"
                  className="fsel--field wa__fsel"
                  value={targetId}
                  onChange={setTargetId}
                  options={clientOptions}
                  placeholder={loaded ? 'Elige un cliente' : 'Cargando…'}
                  ariaLabel="Cliente"
                  searchPlaceholder="Buscar cliente…"
                  clearable={false}
                  renderOption={(o) => (
                    <span className="wa__opt wa__opt--client">
                      <span className="wa__avatar" aria-hidden="true">{o.initials}</span>
                      <span className="wa__opt-name">{o.label}</span>
                    </span>
                  )}
                  renderValue={(o) => (
                    <span className="wa__opt wa__opt--client">
                      <span className="wa__avatar" aria-hidden="true">{o.initials}</span>
                      <span className="wa__opt-name">{o.label}</span>
                    </span>
                  )}
                />
              ) : (
                <FilterSelect
                  key="group"
                  className="fsel--field wa__fsel"
                  value={targetId}
                  onChange={setTargetId}
                  options={groupOptions}
                  placeholder="Elige un grupo"
                  ariaLabel="Grupo"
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

              <h3 className="wa__label wa__label--days">Días</h3>
              <DayPicker
                selected={days}
                onToggle={toggleDay}
                todayKey={todayKey}
                busy={targetType === 'client' ? busy : null}
                holidayOf={holidayOf}
                initialMonth={initialDate || todayKey}
                onMonthChange={onMonthChange}
              />

              <div className="wa__repeat">
                <label className="wa__check">
                  <input type="checkbox" checked={repeat} onChange={e => setRepeat(e.target.checked)} />
                  Repetir cada semana durante
                </label>
                <input
                  type="number"
                  className="wa__weeks"
                  min={2}
                  max={MAX_WEEKS}
                  value={weeks}
                  disabled={!repeat}
                  aria-label="Número de semanas"
                  onChange={e => setWeeks(Math.max(2, Math.min(MAX_WEEKS, Number(e.target.value) || 2)))}
                />
                <span>semanas</span>
              </div>

              {summary && <p className="wa__summary">{summary}</p>}
              {holidayDays.length > 0 && (
                <p className="wa__holiday-warn" role="status">
                  Festivo: {holidayDays.map(d => `${dayLabel(d, false)} (${holidayOf(d).name})`).join(', ')}
                </p>
              )}
            </section>
          </div>

          <div className="wa__foot">
            {errorMsg && <p className="wa__error" role="alert">{errorMsg}</p>}
            <button type="button" className="el__btn el__btn--ghost" onClick={onClose}>Cancelar</button>
            <button type="submit" className="el__btn el__btn--primary" disabled={saving}>
              {saving ? 'Asignando…' : total === 0 ? 'Asignar' : `Asignar ${total} ${total === 1 ? 'sesión' : 'sesiones'}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
