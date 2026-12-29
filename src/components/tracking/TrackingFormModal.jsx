import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { storage } from '../../services/storage';
import { toast } from '../../utils/toast';
import { toDateKey } from '../../utils/dateUtils';
import { createFocusTrap } from '../../utils/focusTrap';
import { overlayCloseProps } from '../../utils/overlayClose';
import { sortByName } from '../../utils/exerciseCatalog';
import { fmtNum, oneRmFromSet, parseTime } from '../../utils/tracking';
import FilterSelect from '../ui/FilterSelect';
import SegmentedControl from '../ui/SegmentedControl';
import '../assign/WorkoutAssignmentModal.css';
import '../ClientFormModal.css';
import '../goals/goals.css';

/* Añadir o editar un dato de la tarjeta Seguimiento: una marca de fuerza, un
   test o el peso corporal. `item` = el documento que se edita (marca, resultado
   del test o peso). */
const TYPES = [{ value: 'fuerza', label: 'Fuerza' }, { value: 'test', label: 'Test' }, { value: 'peso', label: 'Peso corporal' }];
const TITLES = { fuerza: 'Editar marca', test: 'Editar test', peso: 'Editar peso corporal' };
const BETTER = [{ value: 'higher', label: 'Sube' }, { value: 'lower', label: 'Baja' }, { value: 'neutral', label: 'Da igual' }];
const PASS = [{ value: 'true', label: 'Pasa' }, { value: 'false', label: 'No pasa' }];

const str = (v) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(Math.round(v * 1000) / 1000).replace('.', ',') : String(v).replace('.', ','));
const toNum = (s) => { const t = String(s).replace(',', '.').trim(); return t === '' || !Number.isFinite(Number(t)) ? null : Number(t); };
const localDay = (iso) => (iso ? toDateKey(new Date(iso)) : '');

function testValue(def, item) {
  if (!item) return '';
  if (typeof item.booleanValue === 'boolean') return String(item.booleanValue);
  if (item.numericValue === null || item.numericValue === undefined) return item.textValue || '';
  if (def?.valueType !== 'time' || item.numericValue < 60) return str(item.numericValue);
  const m = Math.floor(item.numericValue / 60);
  const s = str(Math.round((item.numericValue - m * 60) * 100) / 100);
  return `${m}:${s.split(',')[0].length < 2 ? '0' : ''}${s}`;
}

export default function TrackingFormModal({ client, type: initialType, item, definitions: initialDefs, onClose, onSaved }) {
  const editing = !!item;
  const today = toDateKey(new Date());
  const [type, setType] = useState(initialType);
  const [definitions, setDefinitions] = useState(initialDefs || []);
  const [exercises, setExercises] = useState([]);
  const [exerciseId, setExerciseId] = useState(type === 'fuerza' && item ? String(item.exerciseId) : null);
  // Las marcas antiguas solo tienen el 1RM: se enseña como kilos, sin repeticiones.
  const oldMark = type === 'fuerza' && editing && !(Number(item.load) > 0);
  const [load, setLoad] = useState(type === 'fuerza' && item ? str(oldMark ? item.value : item.load) : '');
  const [reps, setReps] = useState(type === 'fuerza' && item ? str(item.reps) : '');
  const [rir, setRir] = useState(type === 'fuerza' && item ? str(item.rir) : '');
  const [testId, setTestId] = useState(type === 'test' && item ? String(item.testDefinitionId) : null);
  const [value, setValue] = useState(() => (type === 'test' && item ? testValue((initialDefs || []).find(d => String(d.id) === String(item.testDefinitionId)), item) : type === 'peso' && item ? str(item.value) : ''));
  const [date, setDate] = useState(!item ? today : type === 'test' ? localDay(item.performedAt || item.createdAt) : item.date);
  const [creating, setCreating] = useState(false); // test nuevo aquí mismo
  const [newTest, setNewTest] = useState({ name: '', unit: '', better: 'higher', categoryId: null });
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);

  useEffect(() => { storage.getExercises().then(list => setExercises(list || [])).catch(() => {}); }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);
  useEffect(() => (ref.current ? createFocusTrap(ref.current, document.activeElement) : undefined), []);
  // Al elegir Test, el CMJ y el SJ (cm) se añaden al catálogo si no existen.
  useEffect(() => {
    if (type !== 'test' || editing) return undefined;
    let alive = true;
    storage.addJumpTests(['CMJ', 'SJ']).then(async (added) => {
      const [defs, cats] = await Promise.all([added ? storage.getTestDefinitions() : null, storage.getTestCategories()]);
      if (!alive) return;
      if (defs) setDefinitions(defs);
      setCategories(cats);
    }).catch(err => console.error('Tests de salto', err));
    return () => { alive = false; };
  }, [type, editing]);

  const exerciseOptions = useMemo(() => {
    const opts = sortByName(exercises.filter(e => e.name && e.kind !== 'cardio')).map(e => ({ value: String(e.id), label: e.name }));
    if (exerciseId && !opts.some(o => o.value === exerciseId)) opts.push({ value: exerciseId, label: item?.exerciseName || 'Ejercicio' });
    return opts;
  }, [exercises, exerciseId, item]);
  const testOptions = useMemo(() => [...definitions].filter(d => d.name).sort((a, b) => a.name.localeCompare(b.name, 'es'))
    .map(d => ({ value: String(d.id), label: d.name })), [definitions]);

  const def = definitions.find(d => String(d.id) === testId);
  const unit = creating ? newTest.unit.trim() : def?.valueType === 'time' ? 'min:s o s' : (def?.defaultUnit || def?.unit || '');
  const kind = creating ? 'number' : def?.valueType === 'boolean' ? 'boolean' : def?.valueType === 'text' ? 'text' : def?.valueType === 'time' ? 'time' : 'number';

  const loadN = toNum(load), repsN = toNum(reps), rirN = toNum(rir);
  const oneRm = oldMark && reps.trim() === '' ? loadN : oneRmFromSet({ load: loadN, reps: repsN, rir: rirN });
  const tooMany = repsN > 0 && repsN + Math.max(0, rirN || 0) > 12;

  const saveStrength = async () => {
    const ex = exercises.find(x => String(x.id) === exerciseId);
    if (!exerciseId) return 'Elige el ejercicio.';
    if (!(loadN > 0) || loadN > 1000) return 'Escribe los kilos.';
    const noSet = oldMark && reps.trim() === '';
    if (!noSet && !(Number.isInteger(repsN) && repsN > 0)) return 'Escribe las repeticiones.';
    if (rir.trim() !== '' && !(rirN >= 0 && rirN <= 10)) return 'El RIR va de 0 a 10.';
    if (tooMany) return 'Con más de 12 repeticiones (contando el RIR) no se puede estimar el 1RM.';
    if (!(oneRm > 0) || oneRm > 1000) return 'Revisa los kilos.';
    await storage.saveClientMark({ ...(item || {}), clientId: client.id, exerciseId, exerciseName: ex?.name || item?.exerciseName || '', value: oneRm, date,
      load: noSet ? null : loadN, reps: noSet ? null : repsN, rir: noSet || rir.trim() === '' ? null : rirN });
    return null;
  };

  const saveTest = async () => {
    if (creating ? !newTest.name.trim() : !def) return creating ? 'Escribe el nombre del test.' : 'Elige el test.';
    const raw = String(value).trim();
    if (!raw) return 'Escribe el valor.';
    const num = kind === 'time' ? parseTime(raw) : kind === 'number' ? toNum(raw) : null;
    if ((kind === 'time' || kind === 'number') && num === null) return kind === 'time' ? 'Escribe el tiempo como 1:05,3 o 58,2.' : 'El valor tiene que ser un número.';
    const target = creating
      ? await storage.createTestDefinition({ name: newTest.name.trim(), unit: newTest.unit.trim(), comparisonDirection: newTest.better, categoryId: newTest.categoryId })
      : def;
    // Editando, si no cambia el día se conserva la hora que ya tenía.
    const performedAt = item && localDay(item.performedAt || item.createdAt) === date ? (item.performedAt || item.createdAt) : new Date(`${date}T12:00:00`).toISOString();
    await storage.saveTestResult({
      attemptNumber: 1, observations: '', ...(item || {}), clientId: String(client.id), testDefinitionId: String(target.id), performedAt,
      numericValue: num, booleanValue: kind === 'boolean' ? raw === 'true' : null, textValue: kind === 'text' ? raw : null,
      unit: item?.unit || (kind === 'time' ? '' : target.defaultUnit || target.unit || ''),
    });
    return null;
  };

  const saveWeight = async () => {
    const kg = toNum(value);
    if (!(kg >= 20 && kg <= 400)) return 'Escribe el peso en kg.';
    await storage.saveBodyWeight({ ...(item || {}), clientId: client.id, value: kg, date });
    return null;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!date || date > today) { setError(date ? 'La fecha no puede ser futura.' : 'Elige la fecha.'); return; }
    setBusy(true); setError('');
    try {
      const problem = await (type === 'fuerza' ? saveStrength() : type === 'test' ? saveTest() : saveWeight());
      if (problem) { setError(problem); setBusy(false); return; }
      toast.success('Guardado');
      await onSaved();
    } catch (err) {
      console.error(err);
      setError('No se pudo guardar: ' + (err.message || 'error'));
      setBusy(false);
    }
  };

  const field = (id, label, val, set, props = {}) => (
    <label className="cf__field" htmlFor={id}><span className="cf__label">{label}</span>
      <input id={id} className="cf__input" autoComplete="off" value={val} onChange={ev => { set(ev.target.value); setError(''); }} {...props} />
    </label>
  );
  const dateField = field('tf-date', 'Fecha', date, setDate, { type: 'date', max: today });

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="tf-title" {...overlayCloseProps(busy ? () => {} : onClose)}>
      <div className="el__modal gm tf" ref={ref} onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <h2 id="tf-title" className="wa__title">{editing ? TITLES[type] : 'Añadir a Seguimiento'}</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <form className="wa__form" onSubmit={submit} noValidate>
          <div className="gm__body">
            {!editing && <SegmentedControl ariaLabel="Tipo de dato" size="sm" options={TYPES} value={type} onChange={t => { setType(t); setValue(''); setError(''); }} />}

            {type === 'fuerza' && (
              <>
                <div className="cf__field"><span className="cf__label">Ejercicio</span>
                  <FilterSelect field className="fsel--field" ariaLabel="Ejercicio" placeholder="Elige un ejercicio" searchPlaceholder="Buscar ejercicio…" clearable={false} disabled={!!item?.resultId}
                    options={exerciseOptions} value={exerciseId} onChange={v => { if (v) { setExerciseId(v); setError(''); } }} />
                </div>
                <div className="tf__four">
                  {field('tf-load', 'Kilos', load, setLoad, { inputMode: 'decimal' })}
                  {field('tf-reps', 'Repeticiones', reps, setReps, { inputMode: 'numeric' })}
                  {field('tf-rir', 'RIR (opcional)', rir, setRir, { inputMode: 'decimal' })}
                  {dateField}
                </div>
                <p className="tf__rm" aria-live="polite">1RM estimado: <strong>{oneRm > 0 && !tooMany ? `${fmtNum(oneRm)} kg` : '—'}</strong></p>
              </>
            )}

            {type === 'test' && (
              <>
                {creating ? (
                  <>
                    <div className="gm__two">
                      {field('tf-name', 'Nombre del test', newTest.name, v => setNewTest(n => ({ ...n, name: v })), { maxLength: 80, autoFocus: true })}
                      {field('tf-unit', 'Unidad', newTest.unit, v => setNewTest(n => ({ ...n, unit: v })), { maxLength: 12, placeholder: 'cm, s, rep…' })}
                    </div>
                    <div className="gm__two">
                      {categories.length > 0 && (
                        <div className="cf__field"><span className="cf__label">Categoría</span>
                          <FilterSelect field className="fsel--field" ariaLabel="Categoría del test" clearable={false} searchPlaceholder="Buscar categoría…"
                            options={categories.map(c => ({ value: String(c.id), label: c.name }))} value={newTest.categoryId || String(categories[0].id)} onChange={v => v && setNewTest(n => ({ ...n, categoryId: v }))} />
                        </div>
                      )}
                      <div className="cf__field"><span className="cf__label">Mejor si</span>
                        <SegmentedControl size="sm" ariaLabel="Mejor si" options={BETTER} value={newTest.better} onChange={v => setNewTest(n => ({ ...n, better: v }))} />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="cf__field"><span className="cf__label">Test</span>
                    <FilterSelect field className="fsel--field" ariaLabel="Test" placeholder="Elige un test" searchPlaceholder="Buscar test…" clearable={false} disabled={editing}
                      options={testOptions} value={testId} onChange={v => { if (v) { setTestId(v); setValue(''); setError(''); } }} />
                  </div>
                )}
                {!editing && <button type="button" className="gl__link" onClick={() => { setCreating(c => !c); setValue(''); setError(''); }}>{creating ? 'Elegir uno del catálogo' : 'Crear un test nuevo'}</button>}
                <div className="gm__two">
                  {kind === 'boolean'
                    ? <div className="cf__field"><span className="cf__label">Valor</span><SegmentedControl size="sm" ariaLabel="Valor" options={PASS} value={value} onChange={setValue} /></div>
                    : field('tf-value', `Valor${unit ? ` · ${unit}` : ''}`, value, setValue, { inputMode: kind === 'number' ? 'decimal' : 'text' })}
                  {dateField}
                </div>
              </>
            )}

            {type === 'peso' && (
              <div className="gm__two">
                {field('tf-weight', 'Peso · kg', value, setValue, { inputMode: 'decimal' })}
                {dateField}
              </div>
            )}
          </div>
          {error && <p className="cf__error" role="alert">{error}</p>}
          <div className="wa__foot">
            <button type="button" className="el__btn el__btn--ghost" onClick={onClose} disabled={busy}>Cancelar</button>
            <button type="submit" className="el__btn el__btn--primary" disabled={busy}>{busy ? 'Guardando…' : editing ? 'Guardar' : 'Añadir'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
