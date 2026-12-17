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
 *  `extra`: campo antiguo que solo se enseña si ya tiene contenido. */
export const SECTIONS = [
  { id: 'personal', label: 'Info y datos personales', fields: [
    { key: 'name', label: 'Nombre', kind: 'readonly', derive: (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ') },
    { key: 'phone', label: 'Teléfono', kind: 'text', placeholder: '600 11 22 33', client: 'phone' },
    { key: 'email', label: 'Email', kind: 'text', placeholder: 'nombre@correo.com', client: 'email' },
    { key: 'birthDate', label: 'Fecha de nacimiento', kind: 'date', client: 'birthDate' },
    { key: 'gender', label: 'Sexo', kind: 'gender', client: 'gender' },
    { key: 'height', label: 'Altura (cm)', kind: 'text', placeholder: 'Ej.: 172', client: 'height' },
    { key: 'weight', label: 'Peso (kg)', kind: 'text', placeholder: 'Ej.: 68,5', client: 'weight' },
    { key: 'occupation', label: 'Profesión o actividad diaria', placeholder: 'Ej.: trabaja sentado 8 horas; va al trabajo en bici', client: 'occupation' },
  ] },
  { id: 'availability', label: 'Disponibilidad', fields: [
    { key: 'days', label: 'Días y horarios disponibles', placeholder: 'Ej.: lunes, miércoles y viernes por la mañana' },
    { key: 'equipment', label: 'Material y sitio disponibles', placeholder: 'Ej.: gimnasio del club con barra, mancuernas y bicicleta' },
    { key: 'sessionTime', label: 'Tiempo por sesión', kind: 'text', placeholder: 'Ej.: 60 minutos' },
  ] },
  { id: 'sport', label: 'Deporte', fields: [
    { key: 'sport', label: 'Deporte', kind: 'text', placeholder: 'Ej.: balonmano', client: 'sport' },
    { key: 'strengthExperience', label: 'Experiencia', placeholder: 'Ej.: 2 años con barra, sentadilla y peso muerto', client: 'strengthExperience' },
    { key: 'position', label: 'Posición', kind: 'text', placeholder: 'Ej.: central', client: 'position' },
    { key: 'level', label: 'Nivel', kind: 'text', placeholder: 'Ej.: 1ª Nacional', client: 'level' },
    { key: 'sessionsPerWeek', label: 'Sesiones a la semana', kind: 'text', placeholder: 'Ej.: 4 de equipo y 2 de fuerza', client: 'sessionsPerWeek' },
  ] },
  { id: 'goals', label: 'Objetivos', fields: [
    { key: 'text', label: 'Objetivos', placeholder: 'Ej.: ganar fuerza en tren inferior y volver a competir en enero' },
  ] },
  { id: 'injuries', label: 'Historial de lesiones', fields: [
    { key: 'previous', label: 'Lesiones previas', placeholder: 'Ej.: esguince de tobillo izquierdo en 2023; rotura de ligamento cruzado en 2021' },
    { key: 'current', label: 'Lesiones y molestias actuales', placeholder: 'Ej.: dolor en la rodilla derecha al bajar escaleras, desde octubre' },
  ] },
  { id: 'functional', label: 'Valoración funcional', fields: [
    { key: 'gait', label: 'Marcha', placeholder: 'Ej.: pie derecho en rotación externa al apoyar' },
    { key: 'posture', label: 'Estática postural', placeholder: 'Ej.: hombro derecho elevado; ligera anteversión pélvica' },
    { key: 'globalTests', label: 'Tests globales', placeholder: 'Ej.: sentadilla profunda con talones despegados; FMS 14/21' },
    { key: 'analyticTests', label: 'Tests analíticos', placeholder: 'Ej.: dorsiflexión de tobillo 9 cm izquierdo, 11 cm derecho' },
  ] },
  { id: 'quant', label: 'Valoración cuantitativa', fields: [] },
  { id: 'start', label: 'Por dónde empezar', fields: [
    { key: 'biomechanical', label: 'Limitantes biomecánicos', placeholder: 'Ej.: movilidad limitada de cadera; poca estabilidad de core' },
    { key: 'shortTerm', label: 'Objetivos a corto plazo', placeholder: 'Ej.: 6 semanas de fuerza general antes de empezar con potencia' },
    { key: 'other', label: 'Otros limitantes', extra: true },
    { key: 'origin', label: 'Desde dónde empezamos', extra: true },
  ] },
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

/** Valoración vacía (solo apartados con sus campos en blanco). */
export function emptyAssessment() {
  const sections = {};
  SECTIONS.forEach(s => { sections[s.id] = Object.fromEntries(s.fields.map(f => [f.key, ''])); });
  return { sections, quant: [] };
}

/** Valoraciones de la fase 9d: "Limitantes" (apartado aparte) pasa a "Por dónde
 *  empezar". No se borra nada: lo escrito allí se copia a los campos nuevos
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

/** Campos de la ficha del cliente a actualizar con lo escrito en los apartados 1 y 2. */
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
 *  apartados 1 y 2 con los datos actuales de la ficha. */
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
