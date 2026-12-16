import { toDateKey } from './dateUtils';

/* Valoraciones del deportista (fase 9d). Cada valoración es un documento de
   clients/{clientId}/assessments con un mapa `sections` (un apartado = un mapa
   de campos de texto libre) y la lista `quant` con los tests del catálogo.
   Estado: 'draft' (borrador, se guarda solo) o 'saved' (guardada, con fecha).

   Los apartados 1 y 2 (Información personal y Ficha deportiva) leen y
   escriben los datos de la propia ficha del cliente (`clients/{id}`), para que
   la tarjeta del nombre y la ficha siempre coincidan; la valoración guarda
   además una copia de lo escrito. */

/** kind: 'textarea' (por defecto), 'date', 'text' (una línea) o 'gender'.
 *  `client`: el campo de la ficha del cliente con el que se sincroniza. */
export const SECTIONS = [
  { id: 'personal', label: 'Información personal', fields: [
    { key: 'birthDate', label: 'Fecha de nacimiento', kind: 'date', client: 'birthDate' },
    { key: 'gender', label: 'Sexo', kind: 'gender', client: 'gender' },
    { key: 'phone', label: 'Teléfono', kind: 'text', placeholder: '600 11 22 33', client: 'phone' },
    { key: 'email', label: 'Email', kind: 'text', placeholder: 'nombre@correo.com', client: 'email' },
    { key: 'occupation', label: 'Profesión o actividad diaria', placeholder: 'Ej.: trabaja sentado 8 horas; va al trabajo en bici', client: 'occupation' },
  ] },
  { id: 'sport', label: 'Ficha deportiva', fields: [
    { key: 'sport', label: 'Deporte', kind: 'text', placeholder: 'Ej.: balonmano', client: 'sport' },
    { key: 'position', label: 'Posición', kind: 'text', placeholder: 'Ej.: central', client: 'position' },
    { key: 'level', label: 'Nivel', kind: 'text', placeholder: 'Ej.: 1ª Nacional', client: 'level' },
    { key: 'sessionsPerWeek', label: 'Número de sesiones a la semana', kind: 'text', placeholder: 'Ej.: 4 de equipo y 2 de fuerza', client: 'sessionsPerWeek' },
    { key: 'strengthExperience', label: 'Experiencia en fuerza', placeholder: 'Ej.: 2 años con barra, sentadilla y peso muerto', client: 'strengthExperience' },
  ] },
  { id: 'injuries', label: 'Historial de lesiones', fields: [
    { key: 'current', label: 'Lesiones y molestias actuales', placeholder: 'Ej.: dolor en la rodilla derecha al bajar escaleras, desde octubre' },
    { key: 'previous', label: 'Lesiones previas', placeholder: 'Ej.: esguince de tobillo izquierdo en 2023; rotura de ligamento cruzado en 2021' },
  ] },
  { id: 'goals', label: 'Objetivos', fields: [
    { key: 'text', label: 'Objetivos', placeholder: 'Ej.: ganar fuerza en tren inferior y volver a competir en enero' },
  ] },
  { id: 'functional', label: 'Valoración funcional', fields: [
    { key: 'gait', label: 'Marcha', placeholder: 'Ej.: pie derecho en rotación externa al apoyar' },
    { key: 'posture', label: 'Estática postural', placeholder: 'Ej.: hombro derecho elevado; ligera anteversión pélvica' },
    { key: 'globalTests', label: 'Tests globales', placeholder: 'Ej.: sentadilla profunda con talones despegados; FMS 14/21' },
    { key: 'analyticTests', label: 'Tests analíticos', placeholder: 'Ej.: dorsiflexión de tobillo 9 cm izquierdo, 11 cm derecho' },
  ] },
  { id: 'quant', label: 'Valoración cuantitativa', fields: [] },
  { id: 'limitations', label: 'Limitantes', fields: [
    { key: 'biomechanical', label: 'Limitantes biomecánicos', placeholder: 'Ej.: movilidad limitada de cadera; poca estabilidad de core' },
    { key: 'other', label: 'Otros limitantes', placeholder: 'Ej.: solo puede entrenar por las mañanas; sin acceso a barra' },
  ] },
  { id: 'start', label: 'Punto de partida', fields: [
    { key: 'origin', label: 'Desde dónde empezamos', placeholder: 'Ej.: vuelve tras 3 meses parado; buena base aeróbica' },
    { key: 'shortTerm', label: 'Objetivos a corto plazo (dentro del entrenamiento)', placeholder: 'Ej.: 6 semanas de fuerza general antes de empezar con potencia' },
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

/** Valores de los apartados 1 y 2 a partir de la ficha del cliente. */
export function clientSections(client) {
  const out = {};
  ['personal', 'sport'].forEach(id => {
    out[id] = Object.fromEntries(sectionById(id).fields.map(f => {
      const v = client?.[f.client];
      return [f.key, v === null || v === undefined ? '' : String(v)];
    }));
  });
  return out;
}

/** Campos de la ficha del cliente a actualizar con lo escrito en los apartados 1 y 2. */
export function clientPatch(assessment) {
  const patch = {};
  ['personal', 'sport'].forEach(id => {
    sectionById(id).fields.forEach(f => {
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
  if (previous) {
    SECTIONS.forEach(s => { sections[s.id] = { ...base.sections[s.id], ...(previous.sections?.[s.id] || {}) }; });
  }
  Object.assign(sections, clientSections(client));
  return { sections, quant: (previous?.quant || []).map(q => ({ ...q })) };
}

/** Valoraciones guardadas, de la más reciente a la más antigua. */
export function savedAssessments(list) {
  return (list || [])
    .filter(a => a.status === 'saved')
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
}

export const latestAssessment = (list) => savedAssessments(list)[0] || null;
export const draftAssessment = (list) => (list || []).filter(a => a.status === 'draft').sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0] || null;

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
