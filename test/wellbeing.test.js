import { describe, it, expect } from 'vitest';
import { lowWellbeingIds, wellbeingOf, wellnessScore } from '../src/utils/wellness.js';
import { buildCheckinPayload, defaultCheckinTemplate, normalizeTemplate } from '../src/utils/checkins.js';

const r = (id, wellbeing, day, extra = {}) => ({ id, wellbeing, status: 'submitted', performedAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00Z`, ...extra });

describe('Bienestar por sesión', () => {
  it('solo vale un entero de 1 a 5', () => {
    expect([wellbeingOf({ wellbeing: 4 }), wellbeingOf({ wellbeing: null }), wellbeingOf({}), wellbeingOf({ wellbeing: 6 })]).toEqual([4, null, null, null]);
  });
  it('1 y 2 siempre son bienestar bajo', () => {
    expect([...lowWellbeingIds([r('a', 1, 1), r('b', 2, 2), r('c', 3, 3)])]).toEqual(['a', 'b']);
  });
  it('1,5 puntos por debajo de la media de sus 5 anteriores (y no de más atrás)', () => {
    const cinco = [5, 5, 4, 4, 5].map((v, i) => r(`p${i}`, v, i + 2)); // media 4,6
    expect(lowWellbeingIds([...cinco, r('x', 3, 10)]).has('x')).toBe(true);
    const flojos = [4, 4, 4, 4, 4].map((v, i) => r(`q${i}`, v, i + 5));
    expect(lowWellbeingIds([r('viejo', 5, 1), ...flojos, r('x', 3, 12)]).has('x')).toBe(false);
  });
  it('ordena por fecha y no cuenta borradores ni sesiones sin responder', () => {
    const list = [r('hoy', 3, 20), r('b', 5, 3), r('a', 5, 2), r('borrador', 1, 4, { status: 'draft' }), r('salta', null, 5)];
    expect([...lowWellbeingIds(list)]).toEqual(['hoy']);
  });
});

describe('Check-in sin escalas de bienestar', () => {
  it('la plantilla por defecto y las guardadas ya no las llevan; el resto sigue', () => {
    expect(defaultCheckinTemplate().questions.map(q => q.id)).toEqual(['semana', 'plan', 'molestia', 'cargas', 'peso', 'nota']);
    const t = normalizeTemplate({ dayOfWeek: 2, questions: [{ id: 'sleep', type: 'scale', label: 'Sueño', wellness: 'sleep' }, { id: 'x', type: 'scale', label: 'Motivación', required: true }] });
    expect(t).toEqual({ dayOfWeek: 2, questions: [{ id: 'x', type: 'scale', label: 'Motivación', required: true }] });
  });
  it('las respuestas se guardan y los check-ins antiguos se siguen leyendo', () => {
    const p = buildCheckinPayload(defaultCheckinTemplate(), { semana: 4, peso: '80.5' });
    expect(p.weight).toBe(80.5);
    expect(p.answers.map(a => a.id)).toEqual(['semana', 'peso']);
    expect(wellnessScore({ sleep: 4, fatigue: 3, soreness: 2, stress: 4, mood: 5 })).toBe(3.6);
  });
});
