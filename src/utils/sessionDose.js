/* Dosis de un ejercicio en una línea corta: "4 × 5 · 110 kg", "2 × 20 m",
   "1000 m · Z3". Sirve para la plantilla y para la copia asignada. */
import { formatIntensity, getBlockType } from './blockTypes';
import { isCardioEntry, entryDoseText, entryIntensityText, cadenceText } from './cardioZones';

const has = (v) => v !== null && v !== undefined && String(v).trim() !== '';
const num = (v) => String(v).replace('.', ',');

export function exerciseDose(ex, block) {
  const layout = getBlockType(block?.type).layout;
  if (isCardioEntry(ex)) {
    // En intervalos, la dosis va en la estructura del bloque.
    const parts = layout === 'intervals' ? [] : [entryDoseText(ex), entryIntensityText(ex)];
    return [...parts, cadenceText(ex)].filter(Boolean).join(' · ');
  }
  const reps = has(ex.plannedReps) ? String(ex.plannedReps).trim() : '';
  // En el Mixto las rondas son del bloque, no de cada ejercicio.
  const sets = Number(ex.fromCycle ? ex.plannedSets : (layout === 'mixed' ? 0 : block?.rounds)) || 0;
  const dose = reps && sets > 0 ? `${sets} × ${reps}` : (reps || (sets > 0 ? `${sets} ${sets === 1 ? 'serie' : 'series'}` : ''));
  const load = has(ex.loadValue) ? `${num(ex.loadValue)} kg` : (has(ex.loadPercent) ? `${num(ex.loadPercent)} % 1RM` : '');
  return [dose, load, load ? '' : formatIntensity(ex)].filter(Boolean).join(' · ');
}
