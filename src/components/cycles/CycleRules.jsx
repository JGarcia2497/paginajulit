import { useMemo, useState } from 'react';
import { Wand2, Undo2 } from 'lucide-react';
import FilterSelect from '../ui/FilterSelect';
import SegmentedControl from '../ui/SegmentedControl';
import { RULE_TYPES, sessionLetter } from '../../utils/cycles';

/* Reglas del ciclo: se elige qué hace la regla, a qué sesiones (todas o solo
   las que se marquen: A, B, C…) y a qué ejercicio, y se AÑADE a ese ejercicio.
   Un ejercicio puede tener varias, se aplican en orden y se ven como chips
   bajo su nombre en la tabla. Se puede deshacer. */
export default function CycleRules({ cycle, exerciseById, onAdd, onUndo, canUndo }) {
  const [type, setType] = useState('sets');
  const [target, setTarget] = useState('all');
  const [step, setStep] = useState(1);
  const [deloadWeeks, setDeloadWeeks] = useState([]);
  const [percent, setPercent] = useState(30);
  const [scopeMode, setScopeMode] = useState('all'); // all | some
  const [sessions, setSessions] = useState([0]);

  const targetOptions = useMemo(() => [
    { value: 'all', label: 'Todos los ejercicios' },
    ...cycle.rows.map((r, i) => ({ value: r.id, label: `${i + 1}. ${exerciseById.get(String(r.exerciseId))?.name || 'Ejercicio'}` }))
  ], [cycle.rows, exerciseById]);

  const isDeload = type === 'deload';
  const stepLabel = { sets: 'Series', reps: 'Reps', kg: 'kg', pct: '%', rir: 'RIR −' }[type];
  const scopeOk = scopeMode === 'all' || sessions.length > 0;
  const canApply = cycle.rows.length > 0 && scopeOk && (isDeload ? deloadWeeks.length > 0 && Number(percent) > 0 : Number(step) > 0);
  const letters = Array.from({ length: cycle.perWeek }, (_, i) => i);

  const add = () => {
    const rowId = target === 'all' || !cycle.rows.some(r => r.id === target) ? null : target;
    const scope = scopeMode === 'all' || sessions.length >= cycle.perWeek ? 'all' : [...sessions].sort((a, b) => a - b);
    onAdd(isDeload
      ? { type, weeks: [...deloadWeeks].sort((a, b) => a - b), percent: Number(percent), scope }
      : { type, step: Number(step), scope }, rowId);
  };

  return (
    <section className="bld__card cyr" aria-label="Reglas">
      <span className="cyr__title"><Wand2 size={15} strokeWidth={2} aria-hidden="true" /> Reglas</span>
      <FilterSelect
        size="sm"
        className="fsel--field cyr__type"
        ariaLabel="Tipo de regla"
        clearable={false}
        value={type}
        options={RULE_TYPES}
        onChange={setType}
      />
      {isDeload ? (
        <>
          <div className="cyr__weeks" role="group" aria-label="Semanas de descarga">
            {Array.from({ length: cycle.weeks - 1 }, (_, i) => i + 2).map(w => (
              <button
                key={w}
                type="button"
                className={`cyr__week ${deloadWeeks.includes(w) ? 'cyr__week--on' : ''}`}
                aria-pressed={deloadWeeks.includes(w)}
                onClick={() => setDeloadWeeks(list => (list.includes(w) ? list.filter(x => x !== w) : [...list, w]))}
              >S{w}</button>
            ))}
          </div>
          <label className="cyr__num">
            <span>Reducir series</span>
            <input type="number" min="5" max="90" step="5" value={percent} onChange={e => setPercent(e.target.value)} aria-label="Porcentaje de reducción" />
            <span>%</span>
          </label>
        </>
      ) : (
        <label className="cyr__num">
          <span>{stepLabel}</span>
          <input type="number" min="0" step={type === 'kg' || type === 'pct' ? 0.5 : 1} value={step} onChange={e => setStep(e.target.value)} aria-label="Cantidad por semana" />
        </label>
      )}
      <FilterSelect
        size="sm"
        className="fsel--field cyr__target"
        ariaLabel="Ejercicio al que se aplica"
        clearable={false}
        searchPlaceholder="Buscar ejercicio…"
        value={target}
        options={targetOptions}
        onChange={setTarget}
      />
      {cycle.perWeek > 1 && (
        <div className="cyr__scope">
          <SegmentedControl
            size="sm"
            ariaLabel="Sesiones a las que se aplica"
            value={scopeMode}
            onChange={setScopeMode}
            options={[{ value: 'all', label: 'Todas las sesiones' }, { value: 'some', label: 'Elegir sesiones' }]}
          />
          {scopeMode === 'some' && (
            <div className="cyr__weeks" role="group" aria-label="Sesiones">
              {letters.map(s => (
                <label key={s} className={`cyr__week cyr__session ${sessions.includes(s) ? 'cyr__week--on' : ''}`}>
                  <input
                    type="checkbox"
                    checked={sessions.includes(s)}
                    onChange={() => setSessions(list => (list.includes(s) ? list.filter(x => x !== s) : [...list, s]))}
                  />
                  {sessionLetter(s)}
                </label>
              ))}
            </div>
          )}
        </div>
      )}
      <button type="button" className="cyr__btn cyr__btn--primary" onClick={add} disabled={!canApply} title="Añade la regla al ejercicio; se aplica sobre los valores de la primera semana">Añadir regla</button>
      <button type="button" className="cyr__btn" onClick={onUndo} disabled={!canUndo}>
        <Undo2 size={14} strokeWidth={2} aria-hidden="true" />
        Deshacer
      </button>
    </section>
  );
}
