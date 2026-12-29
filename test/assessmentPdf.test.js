import { describe, it, expect } from 'vitest';
import { buildAssessmentPdfDoc, assessmentPdfFileName } from '../src/utils/assessmentPdf';
import { emptyAssessment, SECTIONS } from '../src/utils/assessments';

// Textos del PDF, en el orden en que se escriben.
const textos = (doc) => [...doc.output().matchAll(/\((.*?)(?<!\\)\) Tj/g)].map(m => m[1].replace(/\\([()\\])/g, '$1'));

describe('PDF de valoración', () => {
  it('sigue las 4 partes, con los campos nuevos y los antiguos', () => {
    const a = { ...emptyAssessment(), date: '2026-12-16', quant: [{ name: 'CMJ', value: '38', unit: 'cm', date: '2026-12-01' }] };
    SECTIONS.forEach(s => s.fields.forEach(f => { a.sections[s.id] = { ...a.sections[s.id], [f.key]: `dato-${s.id}-${f.key}` }; }));
    const t = textos(buildAssessmentPdfDoc(a, { client: { firstName: 'Ana' } }));
    const orden = ['Información personal y deporte', 'Datos personales', 'dato-personal-occupation', 'dato-sport-sport',
      'Lesiones, objetivos y disponibilidad', 'Historial de lesiones', 'dato-injuries-previous', 'Objetivos', 'dato-goals-text', 'Disponibilidad', 'dato-availability-days',
      'Valoración funcional', 'dato-functional-gait', 'Otros tests', 'dato-functional-otherTests', 'Tests cuantitativos', 'CMJ', '38 cm',
      'Notas', 'Limitantes (resumen)', 'dato-start-biomechanical', 'dato-start-shortTerm', 'Correctivos', 'dato-start-correctives', 'dato-start-other', 'dato-start-origin'];
    let desde = -1;
    orden.forEach(x => { const i = t.indexOf(x, desde + 1); expect(i, x).toBeGreaterThan(desde); desde = i; });
    SECTIONS.forEach(s => s.fields.filter(f => f.key !== 'name').forEach(f => expect(t).toContain(`dato-${s.id}-${f.key}`)));
  });
  it('solo imprime lo que tiene contenido', () => {
    const a = { ...emptyAssessment(), date: '2026-12-16', quant: [{ name: 'CMJ', value: '', unit: 'cm' }] };
    a.sections.personal = { name: 'Ana' };
    a.sections.start = { correctives: 'Core' };
    const t = textos(buildAssessmentPdfDoc(a, { client: { firstName: 'Ana' } }));
    expect(t).toContain('Correctivos');
    ['Información personal y deporte', 'Lesiones, objetivos y disponibilidad', 'Valoración funcional', 'Tests cuantitativos', 'CMJ', 'Limitantes (resumen)'].forEach(x => expect(t).not.toContain(x));
  });
  it('una valoración antigua (9d) conserva sus limitantes', () => {
    const t = textos(buildAssessmentPdfDoc({ date: '2026-06-01', status: 'saved', sections: { limitations: { biomechanical: 'Cadera', other: 'Horario' }, goals: { text: 'Competir' } } }, { client: { firstName: 'Ana' } }));
    ['Competir', 'Limitantes (resumen)', 'Cadera', 'Otros limitantes', 'Horario'].forEach(x => expect(t).toContain(x));
  });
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
