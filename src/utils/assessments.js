import { toDateKey } from './dateUtils';

/* Valoraciones del deportista (fase 9d). Cada valoración es un documento de
   clients/{clientId}/assessments con un mapa `sections` (un apartado = un mapa
   de campos de texto libre) y la lista `quant` con los tests del catálogo.
   Estado: 'draft' (borrador, se guarda solo) o 'saved' (guardada, con fecha).

   Los apartados Info personal y Deporte leen y
   escriben los datos de la propia ficha del cliente (`clients/{id}`), para que
   la tarjeta del nombre y la ficha siempre coincidan; la valoración guarda
   además una copia de lo escrito. */

/** kind: 'textarea' (por defecto), 'date', 'text' (una línea), 'gender' o
 *  'readonly' (se rellena desde la ficha y no se edita aquí).
 *  `client`: el campo de la ficha del cliente con el que se sincroniza.
 *  `derive`: cómo sacar el valor de la ficha cuando no es un campo suelto.
 *  `extra`: campo antiguo que solo se enseña si ya tiene contenido.
 *  Los `id` y las `key` están guardados en todas las valoraciones: no se
 *  cambian. En pantalla y en el PDF se agrupan en las 4 partes de PARTS. */
export const SECTIONS = [
  { id: 'personal', label: 'Datos personales', fields: [
    { key: 'name', label: 'Nombre', kind: 'readonly', derive: (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ') },
    { key: 'phone', label: 'Teléfono', kind: 'text', client: 'phone' },
    { key: 'email', label: 'Email', kind: 'text', client: 'email' },
    { key: 'birthDate', label: 'Fecha de nacimiento', kind: 'date', client: 'birthDate' },
    { key: 'gender', label: 'Sexo', kind: 'gender', client: 'gender' },
    { key: 'height', label: 'Altura (cm)', kind: 'text', client: 'height' },
    { key: 'weight', label: 'Peso (kg)', kind: 'text', client: 'weight' },
    { key: 'occupation', label: 'Profesión o actividad diaria', client: 'occupation' },
  ] },
  { id: 'sport', label: 'Deporte', fields: [
    { key: 'sport', label: 'Deporte', kind: 'text', client: 'sport' },
    { key: 'position', label: 'Posición', kind: 'text', client: 'position' },
    { key: 'level', label: 'Nivel', kind: 'text', client: 'level' },
    { key: 'sessionsPerWeek', label: 'Sesiones a la semana', kind: 'text', client: 'sessionsPerWeek' },
    { key: 'strengthExperience', label: 'Experiencia', client: 'strengthExperience' },
  ] },
  { id: 'injuries', label: 'Historial de lesiones', fields: [
    { key: 'previous', label: 'Lesiones previas' },
    { key: 'current', label: 'Lesiones y molestias actuales' },
  ] },
  { id: 'goals', label: 'Objetivos', fields: [
    { key: 'text', label: 'A nivel general' },
  ] },
  { id: 'availability', label: 'Disponibilidad', fields: [
    { key: 'days', label: 'Días y horarios' },
    { key: 'equipment', label: 'Material y sitio' },
    { key: 'sessionTime', label: 'Tiempo por sesión', kind: 'text' },
  ] },
  { id: 'functional', label: 'Valoración funcional', fields: [
    { key: 'gait', label: 'Marcha' },
    { key: 'posture', label: 'Estática postural' },
    { key: 'globalTests', label: 'Tests globales' },
    { key: 'otherTests', label: 'Otros tests' },
    { key: 'analyticTests', label: 'Tests analíticos' },
  ] },
  { id: 'quant', label: 'Tests cuantitativos', fields: [] },
  { id: 'start', label: 'Notas', fields: [
    { key: 'biomechanical', label: 'Limitantes (resumen)' },
    { key: 'shortTerm', label: 'Objetivos a corto plazo' },
    { key: 'correctives', label: 'Correctivos' },
    { key: 'other', label: 'Otros limitantes', extra: true },
    { key: 'origin', label: 'Desde dónde empezamos', extra: true },
  ] },
];

/** Las 4 partes (fase 15) en que se agrupan los apartados guardados. */
export const PARTS = [
  { id: 'info', label: 'Información personal y deporte', sections: ['personal', 'sport'] },
  { id: 'history', label: 'Lesiones, objetivos y disponibilidad', sections: ['injuries', 'goals', 'availability'] },
  { id: 'functional', label: 'Valoración funcional', sections: ['functional', 'quant'] },
  { id: 'notes', label: 'Notas', sections: ['start'] },
];

export const sectionById = (id) => SECTIONS.find(s => s.id === id);

const filled = (v) => typeof v === 'string' ? v.trim().length > 0 : v !== null && v !== undefined && v !== '';

/** ¿Tiene contenido ese apartado? */
export function sectionHasContent(assessment, sectionId) {
  if (!assessment) return false;
  if (sectionId === 'quant') return (assessment.quant || []).some(q => filled(q.value));
  const values = assessment.sections?.[sectionId] || {};
  return Object.values(values).some(filled);
}

/** Posición (0-3) de la parte en la que está un apartado. */
export const partIndexOf = (sectionId) => Math.max(0, PARTS.findIndex(p => p.sections.includes(sectionId)));

/** ¿Hay algo escrito en esa parte? El nombre no cuenta: siempre viene de la ficha. */
export function partHasContent(assessment, part) {
  return part.sections.some(id => (id === 'quant'
    ? sectionHasContent(assessment, id)
    : Object.entries(assessment?.sections?.[id] || {}).some(([k, v]) => !(id === 'personal' && k === 'name') && filled(v))));
}

/** Valoración vacía (solo apartados con sus campos en blanco). */
export function emptyAssessment() {
  const sections = {};
  SECTIONS.forEach(s => { sections[s.id] = Object.fromEntries(s.fields.map(f => [f.key, ''])); });
  return { sections, quant: [] };
}

/** Valoraciones de la fase 9d: "Limitantes" (apartado aparte) pasa a "Notas"
 *  (`start`). No se borra nada: lo escrito allí se copia a los campos nuevos
 *  solo si estos aún no existen, y no se toca el original. */
export function normalizeAssessment(a) {
  if (!a || !a.sections) return a;
  const lim = a.sections.limitations;
  if (!lim) return a;
  const start = { ...(a.sections.start || {}) };
  if (start.biomechanical === undefined && lim.biomechanical) start.biomechanical = lim.biomechanical;
  if (start.other === undefined && lim.other) start.other = lim.other;
  return { ...a, sections: { ...a.sections, start } };
}

/** Valor de un campo de la ficha del cliente (o derivado de ella). */
function clientValue(client, f) {
  const v = f.derive ? f.derive(client) : (f.client ? client?.[f.client] : undefined);
  return v === null || v === undefined ? undefined : String(v);
}

/** Valores de los apartados con datos de la ficha (personal y deporte). */
export function clientSections(client) {
  const out = {};
  ['personal', 'sport'].forEach(id => {
    out[id] = Object.fromEntries(sectionById(id).fields.map(f => [f.key, clientValue(client, f) ?? '']));
  });
  return out;
}

/** Rellena con la ficha los campos de personal y deporte que la valoración no tiene. */
export function fillFromClient(sections, client) {
  const out = { ...sections };
  ['personal', 'sport'].forEach(id => {
    const cur = { ...(out[id] || {}) };
    sectionById(id).fields.forEach(f => {
      if (cur[f.key] === undefined || cur[f.key] === '') cur[f.key] = clientValue(client, f) ?? '';
    });
    out[id] = cur;
  });
  return out;
}

/** Valor que enseña un campo: el de la ficha si lo hay; si no, el de la valoración. */
export function fieldValue(client, assessment, sectionId, f) {
  const fromClient = clientValue(client, f);
  if (fromClient !== undefined && fromClient !== '') return fromClient;
  const own = assessment?.sections?.[sectionId]?.[f.key];
  return own === undefined || own === null ? '' : String(own);
}

/** Campos de la ficha del cliente a actualizar con lo escrito en personal y deporte. */
export function clientPatch(assessment) {
  const patch = {};
  ['personal', 'sport'].forEach(id => {
    sectionById(id).fields.filter(f => f.client).forEach(f => {
      const raw = assessment.sections?.[id]?.[f.key];
      if (raw === undefined) return;
      const v = String(raw).trim();
      patch[f.client] = v === '' ? null : v;
    });
  });
  return patch;
}

/** Valoración nueva: lo de la anterior copiado (sin tocar la original) y los
 *  apartados personal y deporte con los datos actuales de la ficha. */
export function newAssessmentFrom(previous, client) {
  const base = emptyAssessment();
  const sections = { ...base.sections };
  previous = normalizeAssessment(previous);
  if (previous) {
    SECTIONS.forEach(s => { sections[s.id] = { ...base.sections[s.id], ...(previous.sections?.[s.id] || {}) }; });
  }
  const fromClient = clientSections(client);
  ['personal', 'sport'].forEach(id => {
    const merged = { ...sections[id] };
    Object.entries(fromClient[id]).forEach(([k, v]) => { if (v !== '' || !merged[k]) merged[k] = v; });
    sections[id] = merged;
  });
  return { sections, quant: (previous?.quant || []).map(q => ({ ...q })) };
}

/** Una valoración ya guardada (o un borrador) lista para editar: con todos los
 *  campos de ahora y todo lo que ya tuviera, también lo que no se enseña. */
export function assessmentForEdit(assessment, client) {
  const a = normalizeAssessment(assessment);
  return {
    ...a,
    sections: fillFromClient({ ...emptyAssessment().sections, ...a.sections }, client),
    quant: (a.quant || []).map(q => ({ ...q })),
  };
}

/** Tests de una valoración nueva: los de la anterior, sin valor. El que tenían
 *  queda en `prev`, para enseñarlo al lado; los resultados no se tocan. */
export function quantForNew(quant, date) {
  return (quant || []).map(q => ({ testDefinitionId: q.testDefinitionId, name: q.name, unit: q.unit, value: '', date, prev: filled(q.value) ? q.value : (q.prev ?? '') }));
}

/** Valoraciones guardadas, de la más reciente a la más antigua. */
export function savedAssessments(list) {
  return (list || [])
    .filter(a => a.status === 'saved')
    .map(normalizeAssessment)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
}

export const latestAssessment = (list) => savedAssessments(list)[0] || null;
export const draftAssessment = (list) => (list || []).filter(a => a.status === 'draft').map(normalizeAssessment).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0] || null;

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** "12 dic 2026" a partir de AAAA-MM-DD. */
export function assessmentDateLabel(key) {
  if (!key) return '';
  const [y, m, d] = key.split('-').map(Number);
  return `${d} ${MESES[m - 1]} ${y}`;
}

export const GENDER_LABEL = { male: 'Masculino', female: 'Femenino', other: 'Otro' };

/** Edad en años a partir de la fecha de nacimiento, o null. */
export function ageFrom(birth) {
  const b = birth ? new Date(birth) : null;
  if (!b || Number.isNaN(b.getTime())) return null;
  const t = new Date();
  const before = t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate());
  return t.getFullYear() - b.getFullYear() - (before ? 1 : 0);
}

export const todayKey = () => toDateKey(new Date());

/** Valor de un test escrito a mano: número con coma o punto, o tiempo mm:ss(.cc). */
export function parseQuantValue(raw) {
  const s = String(raw ?? '').trim().replace(',', '.');
  if (!s) return null;
  if (s.includes(':')) {
    const [m, sec] = s.split(':');
    const v = Number(m) * 60 + Number(sec);
    return Number.isFinite(v) ? v : null;
  }
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

/** Sin `undefined` (Firestore los rechaza): quita lo que no esté definido. */
export function cleanForSave(value) {
  if (Array.isArray(value)) return value.map(cleanForSave);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, cleanForSave(v)]));
  }
  return value;
}
