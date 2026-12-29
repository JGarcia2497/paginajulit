import { describe, it, expect, vi, beforeEach } from 'vitest';
import { emptyAssessment, sectionHasContent, clientSections, clientPatch, newAssessmentFrom, savedAssessments, latestAssessment, normalizeAssessment, fillFromClient, SECTIONS, PARTS, partIndexOf, partHasContent, assessmentForEdit, quantForNew, draftAssessment, assessmentDateLabel, parseQuantValue, cleanForSave } from '../src/utils/assessments.js';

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

  it('4 partes que reúnen los 8 apartados guardados, sin repetir ni olvidar ninguno', () => {
    expect(PARTS.map(p => p.label)).toEqual(['Información personal y deporte', 'Lesiones, objetivos y disponibilidad', 'Valoración funcional', 'Notas']);
    expect(PARTS.flatMap(p => p.sections)).toEqual(SECTIONS.map(s => s.id));
    expect(['sport', 'goals', 'quant', 'start'].map(partIndexOf)).toEqual([0, 1, 2, 3]);
    const fields = (id) => SECTIONS.find(s => s.id === id).fields.map(f => f.key);
    expect(fields('functional')).toContain('otherTests');
    expect(fields('start')).toEqual(['biomechanical', 'shortTerm', 'correctives', 'other', 'origin']);
    expect(SECTIONS.flatMap(s => s.fields).some(f => 'placeholder' in f)).toBe(false);
  });

  it('una parte cuenta como hecha si tiene algo escrito, aparte del nombre', () => {
    const a = emptyAssessment();
    a.sections.personal.name = 'Ana Pérez';
    expect(PARTS.map(p => partHasContent(a, p))).toEqual([false, false, false, false]);
    a.sections.sport.level = 'Nacional';
    a.quant = [{ testDefinitionId: 't', value: '33' }];
    a.sections.start.correctives = 'Movilidad de tobillo';
    expect(PARTS.map(p => partHasContent(a, p))).toEqual([true, false, true, true]);
  });

  it('una valoración nueva deja los tests sin valor y recuerda el de antes', () => {
    expect(quantForNew([{ testDefinitionId: 't', name: 'CMJ', unit: 'cm', value: '33', resultId: 'r' }, { testDefinitionId: 'u', name: 'SJ', unit: 'cm', value: '', prev: '30' }], '2026-12-29'))
      .toEqual([{ testDefinitionId: 't', name: 'CMJ', unit: 'cm', value: '', date: '2026-12-29', prev: '33' }, { testDefinitionId: 'u', name: 'SJ', unit: 'cm', value: '', date: '2026-12-29', prev: '30' }]);
  });

  it('los limitantes de la fase 9d pasan a "Notas" sin perder nada', () => {
    const old = { sections: { limitations: { biomechanical: 'Cadera', other: 'Solo mañanas' }, start: { origin: 'Vuelve tras parar', shortTerm: '6 semanas' } } };
    const n = normalizeAssessment(old);
    expect(n.sections.start.biomechanical).toBe('Cadera');
    expect(n.sections.start.other).toBe('Solo mañanas');
    expect(n.sections.start.origin).toBe('Vuelve tras parar');
    expect(old.sections.start.biomechanical).toBeUndefined();
    expect(old.sections.limitations.other).toBe('Solo mañanas');
    // Si ya se editó el apartado nuevo (aunque quedara vacío) no se vuelve a copiar.
    const edited = normalizeAssessment({ sections: { limitations: { other: 'x' }, start: { other: '' } } });
    expect(edited.sections.start.other).toBe('');
  });

  it('altura y peso viajan a la ficha y el nombre solo se lee', () => {
    const s = fillFromClient({ personal: { phone: '1' } }, { firstName: 'Ana', lastName: 'Pérez', height: 170, weight: 62.5, phone: '9' });
    expect(s.personal.name).toBe('Ana Pérez');
    expect(s.personal.height).toBe('170');
    expect(s.personal.phone).toBe('1');
    const patch = clientPatch({ sections: { personal: { name: 'Otro', height: '171', weight: '' } } });
    expect(patch.height).toBe('171');
    expect(patch.weight).toBeNull();
    expect('name' in patch).toBe(false);
  });
});

/* Una valoración de antes de la fase 15 se abre, se edita y se guarda: lo
   escrito, los campos antiguos y lo que ya no se enseña siguen ahí. */
const store = vi.hoisted(() => ({ writes: [] }));
vi.mock('../src/services/firestoreService.js', () => ({ firestoreService: { setDocument: async (c, id, data) => { store.writes.push([c, id, data]); } } }));
vi.mock('../src/services/session.js', () => ({ sessionService: { getOrgId: () => 'org', getUserId: () => 'coach', getRole: () => 'coach', getClientId: () => null } }));
vi.mock('../src/config/firebase.js', () => ({ db: {}, auth: {}, default: {} }));

describe('Abrir, editar y guardar una valoración antigua', () => {
  beforeEach(() => { store.writes = []; });
  const old = {
    id: 'v1', orgId: 'org', clientId: 'c', status: 'saved', date: '2026-10-02', savedAt: '2026-10-02T10:00:00.000Z', createdBy: 'coach', createdAt: '2026-10-02T09:00:00.000Z',
    sections: {
      personal: { name: 'Ana Pérez', phone: '600', email: 'a@b.c', birthDate: '1990-05-01', gender: 'female', height: '170', weight: '62,5', occupation: 'Oficina\nBici' },
      availability: { days: 'L y X', equipment: 'Gimnasio', sessionTime: '60' },
      sport: { sport: 'Balonmano', strengthExperience: '2 años', position: 'Central', level: '1ª', sessionsPerWeek: '4' },
      goals: { text: 'Competir' },
      injuries: { previous: 'Tobillo', current: 'Rodilla' },
      functional: { gait: 'a', posture: 'b', globalTests: 'c', analyticTests: 'd' },
      limitations: { biomechanical: 'Cadera', other: 'Solo mañanas' },
      start: { shortTerm: '6 semanas', origin: 'Vuelve tras parar' },
      apartadoDesconocido: { x: 'y' },
    },
    quant: [{ testDefinitionId: 't', name: 'CMJ', unit: 'cm', value: '33', date: '2026-10-02', resultId: 'r1' }],
  };

  it('no pierde ningún campo', async () => {
    const copy = structuredClone(old);
    const doc = assessmentForEdit(latestAssessment([old]), { firstName: 'Ana', lastName: 'Pérez', phone: '600' });
    doc.sections.functional = { ...doc.sections.functional, otherTests: 'Y-balance' };
    doc.sections.start = { ...doc.sections.start, correctives: 'Tobillo' };
    const { storage } = await import('../src/services/storage.js');
    await storage.saveAssessment('c', doc);
    const [path, id, saved] = store.writes[0];
    expect([path, id]).toEqual(['clients/c/assessments', 'v1']);
    expect(saved).toMatchObject({ ...copy, sections: { ...copy.sections } });
    expect(saved.sections.start).toEqual({ biomechanical: 'Cadera', shortTerm: '6 semanas', correctives: 'Tobillo', other: 'Solo mañanas', origin: 'Vuelve tras parar' });
    expect(saved.sections.functional.otherTests).toBe('Y-balance');
    expect(saved.quant).toEqual(copy.quant);
    expect(old).toEqual(copy); // la original no se toca al abrirla
  });
});
