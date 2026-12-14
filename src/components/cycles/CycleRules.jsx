import { useMemo, useState } from 'react';
import { Wand2, Undo2 } from 'lucide-react';
import FilterSelect from '../ui/FilterSelect';
import { RULE_TYPES, applyRule } from '../../utils/cycles';

/* Generador de reglas: parte de la primera columna (S1-A) de cada ejercicio y
   rellena las demás semanas (+N series, +N reps, +N kg, +N %, RIR −N) o
   reduce el volumen en las semanas de descarga. Se puede deshacer. */
export default function CycleRules({ cycle, exerciseById, onApply, onUndo, canUndo }) {
  const [type, setType] = useState('sets');
  const [target, setTarget] = useState('all');
  const [step, setStep] = useState(1);
  const [deloadWeeks, setDeloadWeeks] = useState([]);
  const [percent, setPercent] = useState(30);

  const targetOptions = useMemo(() => [
    { value: 'all', label: 'Todos los ejercicios' },
    ...cycle.rows.map((r, i) => ({ value: r.id, label: `${i + 1}. ${exerciseById.get(String(r.exerciseId))?.name || 'Ejercicio'}` }))
  ], [cycle.rows, exerciseById]);

  const isDeload = type === 'deload';
  const stepLabel = { sets: 'Series', reps: 'Reps', kg: 'kg', pct: '%', rir: 'RIR −' }[type];
  const canApply = cycle.rows.length > 0 && (isDeload ? deloadWeeks.length > 0 && Number(percent) > 0 : Number(step) > 0);

  const apply = () => {
    const rowId = target === 'all' || !cycle.rows.some(r => r.id === target) ? null : target;
    onApply(applyRule(cycle, isDeload
      ? { type, rowId, weeks: deloadWeeks, percent: Number(percent) }
      : { type, rowId, step: Number(step) }));
  };

  return (
    <section className="bld__card cyr" aria-label="Generador de reglas">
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
            {Array.from({ length: cycle.weeks }, (_, i) => i + 1).map(w => (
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
            <span>Reducir volumen</span>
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
      <button type="button" className="cyr__btn cyr__btn--primary" onClick={apply} disabled={!canApply} title="Parte de la primera columna (S1-A) de cada ejercicio">Aplicar</button>
      <button type="button" className="cyr__btn" onClick={onUndo} disabled={!canUndo}>
        <Undo2 size={14} strokeWidth={2} aria-hidden="true" />
        Deshacer
      </button>
    </section>
  );
}
