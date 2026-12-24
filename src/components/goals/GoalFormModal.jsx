import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { storage } from '../../services/storage';
import { toast } from '../../utils/toast';
import { toDateKey } from '../../utils/dateUtils';
import { createFocusTrap } from '../../utils/focusTrap';
import { overlayCloseProps } from '../../utils/overlayClose';
import { GOAL_TYPES, GOAL_STATUS, goalCurrent, goalUnit } from '../../utils/goals';
import FilterSelect from '../ui/FilterSelect';
import SegmentedControl from '../ui/SegmentedControl';
import '../assign/WorkoutAssignmentModal.css';
import '../ClientFormModal.css';
import './goals.css';

/* Añadir o editar un objetivo. Para 1RM, test y peso el valor actual sale
   solo; el valor inicial se propone con el dato de ese momento y se puede
   cambiar. */
const numStr = (v) => (v === null || v === undefined ? '' : String(v));
const toNum = (s) => { const t = String(s).replace(',', '.').trim(); return t === '' || Number.isNaN(Number(t)) ? null : Number(t); };

export default function GoalFormModal({ client, goal, ctx, onClose, onSaved }) {
  const editing = !!goal;
  const [type, setType] = useState(goal?.type || 'oneRm');
  const [exerciseId, setExerciseId] = useState(goal?.exerciseId || null);
  const [testId, setTestId] = useState(goal?.testDefinitionId || null);
  const [title, setTitle] = useState(goal?.title || '');
  const [titleTouched, setTitleTouched] = useState(editing);
  const [start, setStart] = useState(numStr(goal?.startValue));
  const [startTouched, setStartTouched] = useState(editing);
  const [target, setTarget] = useState(numStr(goal?.targetValue));
  const [unit, setUnit] = useState(goal?.unit || '');
  const [currentManual, setCurrentManual] = useState(numStr(goal?.currentValue));
  const [deadline, setDeadline] = useState(goal?.deadline || '');
  const [status, setStatus] = useState(goal?.status || 'active');
  const [exercises, setExercises] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    let alive = true;
    storage.getExercises().then(list => { if (alive) setExercises(list || []); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);
  useEffect(() => (ref.current ? createFocusTrap(ref.current, document.activeElement) : undefined), []);

  const exerciseOptions = useMemo(() => exercises.filter(e => e.name).map(e => ({ value: String(e.id), label: e.name }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es')), [exercises]);
  const testOptions = useMemo(() => (ctx.definitions || []).map(d => ({ value: String(d.id), label: d.name })), [ctx.definitions]);

  // Valor actual del dato elegido, para proponer el inicial.
  const draft = { type, exerciseId, testDefinitionId: testId, currentValue: toNum(currentManual) };
  const live = goalCurrent(draft, ctx);
  const shownUnit = type === 'text' ? unit : goalUnit({ type, testDefinitionId: testId }, ctx.definitions);

  const propose = (patch) => {
    if (editing || startTouched) return;
    const next = goalCurrent({ type, exerciseId, testDefinitionId: testId, ...patch }, ctx);
    setStart(next === null ? '' : String(next));
  };
  const autoTitle = (t, patch = {}) => {
    if (titleTouched) return;
    const ex = exercises.find(e => String(e.id) === String(patch.exerciseId ?? exerciseId));
    const def = (ctx.definitions || []).find(d => String(d.id) === String(patch.testId ?? testId));
    setTitle(t === 'oneRm' ? (ex ? `1RM ${ex.name}` : '') : t === 'test' ? (def?.name || '') : t === 'weight' ? 'Peso corporal' : '');
  };

  const pickType = (t) => {
    setType(t); setError('');
    if (!editing) {
      if (t === 'weight') { const v = goalCurrent({ type: 'weight' }, ctx); if (!startTouched) setStart(v === null ? '' : String(v)); }
      else if (!startTouched) setStart('');
      autoTitle(t);
    }
  };
  const pickExercise = (id) => { setExerciseId(id); setError(''); autoTitle('oneRm', { exerciseId: id }); propose({ exerciseId: id }); };
  const pickTest = (id) => { setTestId(id); setError(''); autoTitle('test', { testId: id }); propose({ testDefinitionId: id }); };

  const submit = async (e) => {
    e.preventDefault();
    const t = title.trim();
    const startN = toNum(start), targetN = toNum(target);
    if (type === 'oneRm' && !exerciseId) return setError('Elige el ejercicio.');
    if (type === 'test' && !testId) return setError('Elige el test.');
    if (!t) return setError('Escribe un título.');
    if (type !== 'text' && targetN === null) return setError('Escribe la meta.');
    setBusy(true);
    try {
      const ex = exercises.find(x => String(x.id) === String(exerciseId));
      const today = toDateKey(new Date());
      const saved = await storage.saveClientGoal({
        ...(goal || {}),
        clientId: client.id,
        title: t,
        type,
        exerciseId: type === 'oneRm' ? exerciseId : null,
        exerciseName: type === 'oneRm' ? (ex?.name || goal?.exerciseName || null) : null,
        testDefinitionId: type === 'test' ? testId : null,
        unit: type === 'text' ? (unit.trim() || null) : null,
        startValue: startN,
        targetValue: targetN,
        currentValue: type === 'text' ? toNum(currentManual) : (goal?.currentValue ?? null),
        deadline: deadline || null,
        status,
        achievedAt: status === 'achieved' ? (goal?.achievedAt || today) : null,
      });
      toast.success(editing ? 'Objetivo guardado' : 'Objetivo añadido');
      onSaved(saved);
    } catch (err) {
      console.error(err);
      setError('No se pudo guardar: ' + (err.message || 'error'));
      setBusy(false);
    }
  };

  const unitSuffix = shownUnit ? ` · ${shownUnit}` : '';
  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="gm-title" {...overlayCloseProps(busy ? () => {} : onClose)}>
      <div className="el__modal gm" ref={ref} onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <h2 id="gm-title" className="wa__title">{editing ? 'Editar objetivo' : 'Añadir objetivo'}</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <form className="wa__form" onSubmit={submit} noValidate>
          <div className="gm__body">
            <div className="cf__field"><span className="cf__label">Tipo</span>
              <SegmentedControl ariaLabel="Tipo de objetivo" size="sm" options={GOAL_TYPES} value={type} onChange={pickType} />
            </div>
            {type === 'oneRm' && (
              <div className="cf__field"><span className="cf__label">Ejercicio</span>
                <FilterSelect field className="fsel--field" ariaLabel="Ejercicio" placeholder="Elige un ejercicio" searchPlaceholder="Buscar ejercicio…" clearable={false}
                  options={exerciseOptions} value={exerciseId ? String(exerciseId) : null} onChange={v => v && pickExercise(v)} />
              </div>
            )}
            {type === 'test' && (
              <div className="cf__field"><span className="cf__label">Test</span>
                <FilterSelect field className="fsel--field" ariaLabel="Test" placeholder="Elige un test" searchPlaceholder="Buscar test…" clearable={false}
                  options={testOptions} value={testId ? String(testId) : null} onChange={v => v && pickTest(v)} />
              </div>
            )}
            <label className="cf__field" htmlFor="gm-title-input"><span className="cf__label">Título</span>
              <input id="gm-title-input" className="cf__input" value={title} maxLength={120} placeholder={type === 'text' ? 'Ej. Dominadas seguidas' : ''}
                onChange={e => { setTitle(e.target.value); setTitleTouched(true); setError(''); }} />
            </label>
            <div className="gm__two">
              <label className="cf__field" htmlFor="gm-start"><span className="cf__label">Valor inicial{unitSuffix}</span>
                <input id="gm-start" className="cf__input" inputMode="decimal" value={start}
                  onChange={e => { setStart(e.target.value); setStartTouched(true); }} />
              </label>
              <label className="cf__field" htmlFor="gm-target"><span className="cf__label">Meta{unitSuffix}</span>
                <input id="gm-target" className="cf__input" inputMode="decimal" value={target} onChange={e => { setTarget(e.target.value); setError(''); }} />
              </label>
            </div>
            {type === 'text' && (
              <div className="gm__two">
                <label className="cf__field" htmlFor="gm-unit"><span className="cf__label">Unidad</span>
                  <input id="gm-unit" className="cf__input" value={unit} maxLength={20} placeholder="kg, rep, min…" onChange={e => setUnit(e.target.value)} />
                </label>
                <label className="cf__field" htmlFor="gm-current"><span className="cf__label">Valor actual</span>
                  <input id="gm-current" className="cf__input" inputMode="decimal" value={currentManual} onChange={e => setCurrentManual(e.target.value)} />
                </label>
              </div>
            )}
            <div className="gm__two">
              <label className="cf__field" htmlFor="gm-deadline"><span className="cf__label">Fecha límite (opcional)</span>
                <input id="gm-deadline" type="date" className="cf__input" value={deadline} onChange={e => setDeadline(e.target.value)} />
              </label>
              {editing && (
                <div className="cf__field"><span className="cf__label">Estado</span>
                  <FilterSelect field className="fsel--field" ariaLabel="Estado del objetivo" clearable={false}
                    options={Object.entries(GOAL_STATUS).map(([value, s]) => ({ value, label: s.label }))} value={status} onChange={v => v && setStatus(v)} />
                </div>
              )}
            </div>
            {type !== 'text' && live !== null && <p className="gm__empty">Ahora: {live}{shownUnit ? ` ${shownUnit}` : ''}</p>}
          </div>
          {error && <p className="cf__error" role="alert">{error}</p>}
          <div className="wa__foot">
            <button type="button" className="el__btn el__btn--ghost" onClick={onClose} disabled={busy}>Cancelar</button>
            <button type="submit" className="el__btn el__btn--primary" disabled={busy}>{editing ? 'Guardar' : 'Añadir objetivo'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
