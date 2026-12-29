import { describe, it, expect } from 'vitest';
import { editableSession } from '../src/utils/sessionCopy';

describe('editar la copia de una persona', () => {
  it('el ciclo resuelto pasa a bloques de fuerza con sus series; el resto queda igual', () => {
    const s = editableSession({ workoutId: 'w1', plannedSnapshot: { name: 'Gym A', blocks: [
      { id: 'c', type: 'cycle', order: 2, rounds: 0, exercises: [{ exerciseId: 'e1', exerciseName: 'Sentadilla', plannedSets: 5, plannedReps: '3', loadValue: 100 }, { exerciseId: 'e2', exerciseName: 'Press', plannedSets: 4 }] },
      { id: 'p', type: 'preparation', order: 1, rounds: 1, exercises: [{ exerciseId: 'e3' }] },
    ] } });
    expect(s.blocks.map(b => [b.type, b.name, b.rounds, b.order])).toEqual([['preparation', undefined, 1, 1], ['strength_single', 'Sentadilla', 5, 2], ['strength_single', 'Press', 4, 3]]);
    expect(s.blocks[1].exercises[0].loadValue).toBe(100);
  });
  it('sin copia no falla', () => { expect(editableSession({ workoutId: 'w' }).blocks).toEqual([]); });
});
