import { describe, it, expect } from 'vitest';
import { buildClientsOverview, nextSessionLabel } from '../src/utils/clientsOverview.js';

const a = (clientId, day, status, name = 'S') => ({ clientId, scheduledAt: day, status, plannedSnapshot: { name } });
const HOY = '2026-12-16';

describe('Resumen de clientes', () => {
  it('etiqueta la próxima sesión', () => {
    expect(nextSessionLabel(null, HOY)).toBe('Nada programado');
    expect(nextSessionLabel('2026-12-16', HOY)).toBe('Hoy');
    expect(nextSessionLabel('2026-12-17', HOY)).toBe('Mañana');
    expect(nextSessionLabel('2026-12-24', HOY)).toBe('Jue 24');
  });

  it('elige la próxima sesión y calcula la adherencia de 30 días', () => {
    const o = buildClientsOverview({
      assignments: [
        a('c1', '2026-12-20', 'pending', 'Lejana'),
        a('c1', '2026-12-18', 'pending', 'Cercana'),
        a('c1', '2026-12-10', 'completed'),
        a('c1', '2026-12-08', 'completed'),
        a('c1', '2026-12-05', 'pending'),          // pasada sin hacer = perdida
        a('c1', '2026-12-04', 'cancelled'),        // no cuenta
        a('c1', '2026-10-01', 'completed'),        // fuera de 30 días
        a('c2', '2026-12-01', 'completed'),
      ],
      programAssignments: [
        { clientId: 'c1', programId: 'p1', status: 'active', startDate: '2026-12-01' },
        { clientId: 'c1', programId: 'p2', status: 'completed', startDate: '2026-12-10' },
      ],
      programs: [{ id: 'p1', name: 'Fuerza 8' }, { id: 'p2', name: 'Otro' }],
    }, HOY);
    expect(o.c1).toMatchObject({ nextDate: '2026-12-18', nextName: 'Cercana', program: 'Fuerza 8', done: 2, total: 3, pct: 67 });
    expect(o.c2).toMatchObject({ nextDate: null, done: 1, total: 1, pct: 100 });
  });
});
