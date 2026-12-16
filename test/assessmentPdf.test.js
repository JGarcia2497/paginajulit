import { describe, it, expect } from 'vitest';
import { buildAssessmentPdfDoc, assessmentPdfFileName } from '../src/utils/assessmentPdf';
import { emptyAssessment } from '../src/utils/assessments';

describe('PDF de valoración', () => {
  it('pagina textos largos y omite apartados vacíos', () => {
    const a = { ...emptyAssessment(), date: '2026-12-16' };
    a.sections.goals.text = Array.from({ length: 120 }, (_, i) => `Línea ${i} de objetivos con texto largo para que haya que partirla en varias líneas de la página`).join('\n');
    a.quant = [{ name: 'CMJ', value: '38', unit: 'cm', date: '2026-12-01' }];
    const doc = buildAssessmentPdfDoc(a, { client: { firstName: 'Ana', lastName: 'Pérez' }, coachName: 'Julen' });
    expect(doc.getNumberOfPages()).toBeGreaterThan(2);
    const vacio = buildAssessmentPdfDoc({ ...emptyAssessment(), date: '2026-12-16' }, { client: { firstName: 'Ana' } });
    expect(vacio.getNumberOfPages()).toBe(1);
  });
  it('nombre del archivo', () => {
    expect(assessmentPdfFileName({ firstName: 'Ana', lastName: 'Pérez' }, { date: '2026-12-16' })).toBe('Valoracion Ana Perez 2026-12-16.pdf');
  });
});
