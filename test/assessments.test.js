import { describe, it, expect } from 'vitest';
import { emptyAssessment, sectionHasContent, clientSections, clientPatch, newAssessmentFrom, savedAssessments, latestAssessment, draftAssessment, assessmentDateLabel, parseQuantValue, cleanForSave } from '../src/utils/assessments.js';

describe('Valoraciones', () => {
  it('detecta qué apartados tienen contenido', () => {
    const a = emptyAssessment();
    expect(sectionHasContent(a, 'injuries')).toBe(false);
    a.sections.injuries.current = '  ';
    expect(sectionHasContent(a, 'injuries')).toBe(false);
    a.sections.injuries.current = 'Rodilla';
    expect(sectionHasContent(a, 'injuries')).toBe(true);
    a.quant = [{ testDefinitionId: 't', value: 30 }];
    expect(sectionHasContent(a, 'quant')).toBe(true);
  });

  it('los apartados 1 y 2 salen de la ficha y se devuelven a ella', () => {
    const client = { birthDate: '1990-05-01', gender: 'male', phone: '600', sport: 'Balonmano', position: 'Central', level: null };
    const s = clientSections(client);
    expect(s.personal.birthDate).toBe('1990-05-01');
    expect(s.sport.sport).toBe('Balonmano');
    expect(s.sport.level).toBe('');
    const a = { sections: { personal: { ...s.personal, phone: '611' }, sport: { ...s.sport, position: '  ' } } };
    const patch = clientPatch(a);
    expect(patch.phone).toBe('611');
    expect(patch.position).toBeNull();
    expect(patch.sport).toBe('Balonmano');
  });

  it('una valoración nueva copia la anterior sin modificarla y usa los datos actuales de la ficha', () => {
    const prev = { sections: { injuries: { current: 'Rodilla', previous: '' }, sport: { sport: 'Antiguo' } }, quant: [{ testDefinitionId: 't', value: 3 }] };
    const n = newAssessmentFrom(prev, { sport: 'Actual' });
    expect(n.sections.injuries.current).toBe('Rodilla');
    expect(n.sections.sport.sport).toBe('Actual');
    n.quant[0].value = 9;
    n.sections.injuries.current = 'Cambiado';
    expect(prev.quant[0].value).toBe(3);
    expect(prev.sections.injuries.current).toBe('Rodilla');
  });

  it('ordena las guardadas y separa el borrador', () => {
    const list = [
      { id: 1, status: 'saved', date: '2026-10-01' },
      { id: 2, status: 'saved', date: '2026-12-12' },
      { id: 3, status: 'draft', updatedAt: '2026-12-15' },
    ];
    expect(savedAssessments(list).map(a => a.id)).toEqual([2, 1]);
    expect(latestAssessment(list).id).toBe(2);
    expect(draftAssessment(list).id).toBe(3);
    expect(latestAssessment([])).toBeNull();
    expect(assessmentDateLabel('2026-12-12')).toBe('12 dic 2026');
  });

  it('valores de test y limpieza de undefined', () => {
    expect(parseQuantValue('4,52')).toBe(4.52);
    expect(parseQuantValue('1:05.5')).toBe(65.5);
    expect(parseQuantValue('abc')).toBeNull();
    expect(parseQuantValue('')).toBeNull();
    expect(cleanForSave({ a: 1, b: undefined, c: [{ d: undefined, e: 2 }] })).toEqual({ a: 1, c: [{ e: 2 }] });
  });
});
