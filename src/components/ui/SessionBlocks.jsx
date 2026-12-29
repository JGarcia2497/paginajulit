import { getBlockType } from '../../utils/blockTypes';
import { continuousStructureLines, intervalStructureLines, mixedStructureText } from '../../utils/cardioZones';
import { exerciseDose } from '../../utils/sessionDose';
import './SessionBlocks.css';

const structure = (block) => {
  const layout = getBlockType(block.type).layout;
  if (layout === 'intervals') return intervalStructureLines(block).join(' · ');
  if (layout === 'mixed') return mixedStructureText(block);
  if (layout === 'continuous') return continuousStructureLines(block).join(' · ');
  return '';
};

/* Ejercicios de una sesión agrupados por bloque, en líneas finas: nombre a la
   izquierda y dosis a la derecha. `nameOf` da el nombre cuando la sesión es
   una plantilla (la copia asignada ya lo lleva). */
export default function SessionBlocks({ blocks = [], nameOf }) {
  if (!blocks.length) return <p className="sb__muted">Sin ejercicios.</p>;
  return blocks.map((b, i) => {
    const exercises = (b.exercises || []).map(ex => ({ ...ex, exerciseName: ex.exerciseName || nameOf?.(ex.exerciseId) || 'Ejercicio' }));
    const text = structure({ ...b, exercises });
    return (
      <section key={b.id || i} className="sb">
        <h4 className="sb__name">{b.name || 'Bloque'}</h4>
        {text && <p className="sb__muted">{text}</p>}
        <ul className="sb__list">
          {exercises.map((ex, j) => (
            <li key={ex.id || j} className="sb__row"><span>{ex.exerciseName}</span><span className="sb__dose">{exerciseDose(ex, b)}</span></li>
          ))}
        </ul>
      </section>
    );
  });
}
