import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, X, Trash2, Pencil } from 'lucide-react';
import { storage } from '../services/storage';
import { toast } from '../utils/toast';
import { toDateKey, formatDayKey } from '../utils/dateUtils';
import { sortByName } from '../utils/exerciseCatalog';
import { GOAL_TYPES, GOAL_STATUS, goalCurrent, goalProgress, goalOverdue } from '../utils/goals';
import FilterSelect from './ui/FilterSelect';
import SegmentedControl from './ui/SegmentedControl';
import './ClientMarks.css';
import './ClientGoals.css';

/* Objetivos y limitantes de un cliente (pestaña Valoración).
   - Objetivo: título, tipo (test, 1RM, peso o texto), valor inicial, meta y
     fecha límite opcional. En test y 1RM el valor actual sale solo del último
     test o de las Marcas; en peso y texto se escribe a mano. Estados: activo,
     conseguido, descartado.
   - Limitante: título, zona, desde cuándo, activa o resuelta y una nota corta.
     Las activas salen en el Resumen. */

const nf = new Intl.NumberFormat('es', { maximumFractionDigits: 2 });
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(String(v).replace(',', '.')));
const EMPTY_GOAL = { id: null, title: '', type: 'oneRm', testDefinitionId: null, exerciseId: null, startValue: '', targetValue: '', currentValue: '', targetText: '', deadline: '', status: 'active' };
const EMPTY_LIM = { id: null, title: '', zone: '', since: '', status: 'active', note: '' };

export default function ClientGoals({ clientId, readOnly = false }) {
  const [state, setState] = useState('loading');
  const [goals, setGoals] = useState([]);
  const [limitations, setLimitations] = useState([]);
  const [ctx, setCtx] = useState({ testResults: [], definitions: [], markMap: new Map() });
  const [exercises, setExercises] = useState([]);
  const [goalForm, setGoalForm] = useState(null);
  const [limForm, setLimForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const today = toDateKey(new Date());

  const load = useCallback(async () => {
    try {
      const [g, l, testResults, definitions, markData, ex] = await Promise.all([
        storage.getClientGoals(clientId),
        storage.getClientLimitations(clientId),
        storage.getTestResults(clientId),
        storage.getTestDefinitions(),
        storage.getClientMarkData(clientId),
        storage.getExercises(),
      ]);
      setGoals(g);
      setLimitations(l);
      setCtx({ testResults, definitions, markMap: markData.map });
      setExercises(ex);
      setState('ready');
    } catch (err) {
      console.error('Error cargando objetivos y limitantes', err);
      setState('error');
    }
  }, [clientId]);

  useEffect(() => { load(); }, [load]);

  const exerciseOptions = useMemo(() => sortByName(exercises).map(e => ({ value: String(e.id), label: e.name })), [exercises]);
  const testOptions = useMemo(() => [...ctx.definitions].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es')).map(d => ({ value: String(d.id), label: d.name })), [ctx.definitions]);

  const sortedGoals = useMemo(() => {
    const order = { active: 0, achieved: 1, discarded: 2 };
    return [...goals].sort((a, b) => order[a.status] - order[b.status] || String(a.createdAt).localeCompare(String(b.createdAt)));
  }, [goals]);
  const sortedLims = useMemo(() => [...limitations].sort((a, b) => (a.status === b.status ? String(b.since || '').localeCompare(String(a.since || '')) : a.status === 'active' ? -1 : 1)), [limitations]);

  const unitOf = (g) => (g.type === 'test'
    ? (ctx.definitions.find(d => String(d.id) === String(g.testDefinitionId))?.unit || ctx.definitions.find(d => String(d.id) === String(g.testDefinitionId))?.defaultUnit || '')
    : g.type === 'text' ? '' : 'kg');

  /* ── Objetivos ── */
  const openGoal = (g) => setGoalForm(g ? {
    ...EMPTY_GOAL, ...g,
    startValue: g.startValue ?? '', targetValue: g.targetValue ?? '', currentValue: g.currentValue ?? '',
    targetText: g.targetText || '', deadline: g.deadline || '',
  } : { ...EMPTY_GOAL });

  const saveGoal = async (e) => {
    e.preventDefault();
    const f = goalForm;
    if (!f.title.trim()) return toast.error('Escribe el título del objetivo.');
    if (f.type === 'test' && !f.testDefinitionId) return toast.error('Elige el test.');
    if (f.type === 'oneRm' && !f.exerciseId) return toast.error('Elige el ejercicio.');
    if (f.type !== 'text' && num(f.targetValue) === null) return toast.error('Escribe la meta.');
    if (f.type === 'text' && !f.targetText.trim()) return toast.error('Escribe la meta.');
    const ex = exercises.find(x => String(x.id) === String(f.exerciseId));
    const draft = { ...f, exerciseName: ex?.name || null };
    // Sin valor inicial, se toma el actual (si ya existe).
    let start = num(f.startValue);
    if (start === null && (f.type === 'test' || f.type === 'oneRm')) start = goalCurrent(draft, ctx);
    setSaving(true);
    try {
      await storage.saveClientGoal({
        ...draft,
        clientId,
        unit: unitOf(draft) || null,
        startValue: f.type === 'text' ? null : start,
        targetValue: f.type === 'text' ? null : num(f.targetValue),
        currentValue: f.type === 'weight' ? num(f.currentValue) : null,
        targetText: f.type === 'text' ? f.targetText.trim() : null,
        testDefinitionId: f.type === 'test' ? String(f.testDefinitionId) : null,
        exerciseId: f.type === 'oneRm' ? String(f.exerciseId) : null,
        exerciseName: f.type === 'oneRm' ? ex?.name || null : null,
        deadline: f.deadline || null,
      });
      toast.success('Objetivo guardado');
      setGoalForm(null);
      await load();
    } catch (err) {
      toast.error(err.message || 'No se pudo guardar el objetivo.');
    } finally {
      setSaving(false);
    }
  };

  const deleteGoal = async () => {
    if (!window.confirm(`¿Eliminar el objetivo "${goalForm.title}"? No se puede deshacer.`)) return;
    try {
      await storage.deleteClientGoal(goalForm.id);
      setGoalForm(null);
      await load();
    } catch (err) {
      toast.error(err.message || 'No se pudo eliminar el objetivo.');
    }
  };

  /* ── Limitantes ── */
  const saveLim = async (e) => {
    e.preventDefault();
    const f = limForm;
    if (!f.title.trim()) return toast.error('Escribe el título de la limitante.');
    setSaving(true);
    try {
      await storage.saveClientLimitation({ ...f, clientId, zone: f.zone.trim(), note: f.note.trim() });
      toast.success('Limitante guardada');
      setLimForm(null);
      await load();
    } catch (err) {
      toast.error(err.message || 'No se pudo guardar la limitante.');
    } finally {
      setSaving(false);
    }
  };

  const deleteLim = async () => {
    if (!window.confirm(`¿Eliminar la limitante "${limForm.title}"? No se puede deshacer.`)) return;
    try {
      await storage.deleteClientLimitation(limForm.id);
      setLimForm(null);
      await load();
    } catch (err) {
      toast.error(err.message || 'No se pudo eliminar la limitante.');
    }
  };

  const setG = (patch) => setGoalForm(f => ({ ...f, ...patch }));
  const setL = (patch) => setLimForm(f => ({ ...f, ...patch }));

  if (state === 'loading') return <p className="mk__state" role="status">Cargando objetivos…</p>;
  if (state === 'error') return <p className="mk__state" role="alert">No se pudieron cargar los objetivos. <button type="button" className="mk__btn" onClick={load}>Reintentar</button></p>;

  return (
    <div className="gl">
      {/* ── Objetivos ── */}
      <section className="mk" aria-label="Objetivos">
        <div className="mk__toolbar">
          <h3 className="gl__title">Objetivos</h3>
          {!readOnly && !goalForm && (
            <button type="button" className="mk__btn mk__btn--primary" onClick={() => openGoal(null)}>
              <Plus size={14} strokeWidth={2.25} aria-hidden="true" />
              Añadir objetivo
            </button>
          )}
        </div>

        {goalForm && !readOnly && (
          <form className="gl__form" onSubmit={saveGoal}>
            <div className="mk__field gl__wide">
              <label className="mk__label" htmlFor="gl-title">Título</label>
              <input id="gl-title" className="mk__input" value={goalForm.title} maxLength={120} placeholder="Sentadilla 140 kg" onChange={e => setG({ title: e.target.value })} autoFocus />
            </div>
            <div className="mk__field">
              <span className="mk__label">Tipo</span>
              <SegmentedControl ariaLabel="Tipo de objetivo" options={GOAL_TYPES} value={goalForm.type} onChange={v => setG({ type: v })} />
            </div>
            {goalForm.type === 'test' && (
              <div className="mk__field gl__wide">
                <span className="mk__label">Test</span>
                <FilterSelect className="fsel--field" ariaLabel="Test del objetivo" placeholder="Elige un test" searchPlaceholder="Buscar test…" clearable={false} value={goalForm.testDefinitionId} options={testOptions} onChange={v => setG({ testDefinitionId: v })} />
              </div>
            )}
            {goalForm.type === 'oneRm' && (
              <div className="mk__field gl__wide">
                <span className="mk__label">Ejercicio</span>
                <FilterSelect className="fsel--field" ariaLabel="Ejercicio del objetivo" placeholder="Elige un ejercicio" searchPlaceholder="Buscar ejercicio…" clearable={false} value={goalForm.exerciseId} options={exerciseOptions} onChange={v => setG({ exerciseId: v })} />
              </div>
            )}
            {goalForm.type === 'text' ? (
              <div className="mk__field gl__wide">
                <label className="mk__label" htmlFor="gl-text">Meta</label>
                <input id="gl-text" className="mk__input" value={goalForm.targetText} maxLength={200} placeholder="Correr 10 km sin parar" onChange={e => setG({ targetText: e.target.value })} />
              </div>
            ) : (
              <>
                <div className="mk__field">
                  <label className="mk__label" htmlFor="gl-start">Valor inicial{unitOf(goalForm) ? ` (${unitOf(goalForm)})` : ''}</label>
                  <input id="gl-start" className="mk__input" inputMode="decimal" value={goalForm.startValue} onChange={e => setG({ startValue: e.target.value })} />
                </div>
                <div className="mk__field">
                  <label className="mk__label" htmlFor="gl-target">Meta{unitOf(goalForm) ? ` (${unitOf(goalForm)})` : ''}</label>
                  <input id="gl-target" className="mk__input" inputMode="decimal" value={goalForm.targetValue} onChange={e => setG({ targetValue: e.target.value })} />
                </div>
              </>
            )}
            {goalForm.type === 'weight' && (
              <div className="mk__field">
                <label className="mk__label" htmlFor="gl-current">Peso actual (kg)</label>
                <input id="gl-current" className="mk__input" inputMode="decimal" value={goalForm.currentValue} onChange={e => setG({ currentValue: e.target.value })} />
              </div>
            )}
            <div className="mk__field">
              <label className="mk__label" htmlFor="gl-deadline">Fecha límite</label>
              <input id="gl-deadline" type="date" className="mk__input" value={goalForm.deadline} onChange={e => setG({ deadline: e.target.value })} />
            </div>
            {goalForm.id && (
              <div className="mk__field">
                <span className="mk__label">Estado</span>
                <SegmentedControl ariaLabel="Estado del objetivo" options={Object.entries(GOAL_STATUS).map(([value, s]) => ({ value, label: s.label }))} value={goalForm.status} onChange={v => setG({ status: v })} />
              </div>
            )}
            <div className="mk__form-actions gl__wide">
              <button type="submit" className="mk__btn mk__btn--primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
              <button type="button" className="mk__btn" onClick={() => setGoalForm(null)}><X size={14} strokeWidth={2} aria-hidden="true" />Cancelar</button>
              {goalForm.id && <button type="button" className="mk__btn gl__danger" onClick={deleteGoal}><Trash2 size={14} strokeWidth={2} aria-hidden="true" />Eliminar</button>}
            </div>
          </form>
        )}

        {sortedGoals.length === 0 ? (
          <p className="mk__state">Todavía no hay objetivos.</p>
        ) : (
          <ul className="gl__list" aria-label="Objetivos del cliente">
            {sortedGoals.map(g => {
              const cur = goalCurrent(g, ctx);
              const pct = goalProgress(g, cur);
              const unit = g.unit ? ` ${g.unit}` : '';
              const overdue = goalOverdue(g, today);
              return (
                <li key={g.id} className={`gl__row ${g.status !== 'active' ? 'gl__row--off' : ''}`}>
                  <span className="gl__bar" style={{ background: GOAL_STATUS[g.status]?.color }} aria-hidden="true" />
                  <div className="gl__main">
                    <span className="gl__name">{g.title}</span>
                    <span className="gl__aux">
                      {g.type === 'text' ? g.targetText : `${g.startValue !== null ? nf.format(g.startValue) : '—'} → ${nf.format(g.targetValue)}${unit}`}
                      {g.deadline && <span className={overdue ? 'gl__late' : ''}> · hasta {formatDayKey(g.deadline)}</span>}
                    </span>
                  </div>
                  <div className="gl__prog">
                    {pct !== null ? (
                      <>
                        <div className="gl__track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Progreso de ${g.title}`}><span style={{ width: `${pct}%` }} /></div>
                        <span className="gl__pct">{pct} %{cur !== null ? ` · ${nf.format(cur)}${unit}` : ''}</span>
                      </>
                    ) : (
                      <span className="gl__pct">{cur !== null ? `${nf.format(cur)}${unit}` : g.type === 'text' ? '' : 'Sin dato actual'}</span>
                    )}
                  </div>
                  <span className="gl__state">{GOAL_STATUS[g.status]?.label}</span>
                  {!readOnly && (
                    <button type="button" className="mk__icon" onClick={() => openGoal(g)} aria-label={`Editar el objetivo ${g.title}`} title="Editar"><Pencil size={14} strokeWidth={2} aria-hidden="true" /></button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ── Limitantes ── */}
      <section className="mk" aria-label="Limitantes">
        <div className="mk__toolbar">
          <h3 className="gl__title">Limitantes</h3>
          {!readOnly && !limForm && (
            <button type="button" className="mk__btn mk__btn--primary" onClick={() => setLimForm({ ...EMPTY_LIM })}>
              <Plus size={14} strokeWidth={2.25} aria-hidden="true" />
              Añadir limitante
            </button>
          )}
        </div>

        {limForm && !readOnly && (
          <form className="gl__form" onSubmit={saveLim}>
            <div className="mk__field gl__wide">
              <label className="mk__label" htmlFor="gl-ltitle">Título</label>
              <input id="gl-ltitle" className="mk__input" value={limForm.title} maxLength={120} placeholder="Tendinitis rotuliana" onChange={e => setL({ title: e.target.value })} autoFocus />
            </div>
            <div className="mk__field">
              <label className="mk__label" htmlFor="gl-zone">Zona</label>
              <input id="gl-zone" className="mk__input" value={limForm.zone} maxLength={60} placeholder="Rodilla derecha" onChange={e => setL({ zone: e.target.value })} />
            </div>
            <div className="mk__field">
              <label className="mk__label" htmlFor="gl-since">Desde</label>
              <input id="gl-since" type="date" className="mk__input" value={limForm.since} onChange={e => setL({ since: e.target.value })} />
            </div>
            <div className="mk__field">
              <span className="mk__label">Estado</span>
              <SegmentedControl ariaLabel="Estado de la limitante" options={[{ value: 'active', label: 'Activa' }, { value: 'resolved', label: 'Resuelta' }]} value={limForm.status} onChange={v => setL({ status: v })} />
            </div>
            <div className="mk__field gl__wide">
              <label className="mk__label" htmlFor="gl-note">Nota</label>
              <input id="gl-note" className="mk__input" value={limForm.note} maxLength={500} placeholder="Evitar saltos y zancadas profundas" onChange={e => setL({ note: e.target.value })} />
            </div>
            <div className="mk__form-actions gl__wide">
              <button type="submit" className="mk__btn mk__btn--primary" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
              <button type="button" className="mk__btn" onClick={() => setLimForm(null)}><X size={14} strokeWidth={2} aria-hidden="true" />Cancelar</button>
              {limForm.id && <button type="button" className="mk__btn gl__danger" onClick={deleteLim}><Trash2 size={14} strokeWidth={2} aria-hidden="true" />Eliminar</button>}
            </div>
          </form>
        )}

        {sortedLims.length === 0 ? (
          <p className="mk__state">Todavía no hay limitantes.</p>
        ) : (
          <ul className="gl__list" aria-label="Limitantes del cliente">
            {sortedLims.map(l => (
              <li key={l.id} className={`gl__row gl__row--lim ${l.status !== 'active' ? 'gl__row--off' : ''}`}>
                <span className="gl__bar" style={{ background: l.status === 'active' ? 'var(--orange)' : 'var(--gray-400)' }} aria-hidden="true" />
                <div className="gl__main">
                  <span className="gl__name">{l.title}</span>
                  {l.note && <span className="gl__aux">{l.note}</span>}
                </div>
                <span className="gl__aux gl__zone">{l.zone}</span>
                <span className="gl__aux">{l.since ? `desde ${formatDayKey(l.since)}` : ''}</span>
                <span className="gl__state">{l.status === 'active' ? 'Activa' : 'Resuelta'}</span>
                {!readOnly && (
                  <button type="button" className="mk__icon" onClick={() => setLimForm({ ...EMPTY_LIM, ...l, zone: l.zone || '', since: l.since || '', note: l.note || '' })} aria-label={`Editar la limitante ${l.title}`} title="Editar"><Pencil size={14} strokeWidth={2} aria-hidden="true" /></button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
