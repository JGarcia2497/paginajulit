/* Check-in semanal (fase 10).
   - Cada semana hay UN check-in por deportista: id `${clientId}_${weekKey}`.
   - `weekKey` es el día en que se abre (por defecto el domingo): el último
     día configurado que no sea posterior a hoy. El deportista lo ve desde ese
     día hasta que lo envía.
   Funciones puras (sin Firestore). */

import { toDateKey } from './dateUtils';

const parse = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };

export const DEFAULT_CHECKIN_DAY = 6; // 0 = lunes … 6 = domingo
export const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

/* Último día `dayOfWeek` (0 = lunes) que no es posterior a `todayKey`. */
export function checkinWeekKey(todayKey, dayOfWeek = DEFAULT_CHECKIN_DAY) {
  const d = parse(todayKey);
  const dow = (d.getDay() + 6) % 7;
  const back = (dow - Number(dayOfWeek) + 7) % 7;
  d.setDate(d.getDate() - back);
  return toDateKey(d);
}

export const checkinId = (clientId, weekKey) => `${clientId}_${weekKey}`;

/* ── Plantilla (Ajustes › Catálogos › Check-in) ──
   `checkin_templates/{orgId}`: { dayOfWeek, questions: [...] }.
   Cada pregunta: { id, type, label, required, ... }
   - type 'scale': de 1 a 5. Con `wellness` ('sleep' | 'fatigue' | 'soreness' |
     'stress' | 'mood') cuenta para el bienestar (primera pantalla).
   - type 'yesno': sí/no; con `followUp` se pide ese texto si responde que sí.
   - type 'choice': una de `options`.
   - type 'number': un número con `unit` (kg, cm...); con `special: 'weight'`
     es el peso corporal (se guarda también en `checkin.weight`).
   - type 'text': texto corto. */

export const QUESTION_TYPES = [
  { value: 'scale', label: 'Escala 1-5' },
  { value: 'yesno', label: 'Sí / no' },
  { value: 'choice', label: 'Elegir una' },
  { value: 'number', label: 'Número' },
  { value: 'text', label: 'Texto corto' },
];

export const MAX_QUESTIONS = 30;
export const MAX_TEXT = 200;

export function defaultCheckinTemplate() {
  return {
    dayOfWeek: DEFAULT_CHECKIN_DAY,
    questions: [
      { id: 'semana', type: 'scale', label: '¿Cómo ha ido la semana?', required: true },
      { id: 'plan', type: 'scale', label: '¿Has podido seguir el plan?', required: true },
      { id: 'sleep', type: 'scale', label: 'Sueño', required: true, wellness: 'sleep' },
      { id: 'fatigue', type: 'scale', label: 'Fatiga', required: true, wellness: 'fatigue' },
      { id: 'soreness', type: 'scale', label: 'Dolor muscular', required: true, wellness: 'soreness' },
      { id: 'stress', type: 'scale', label: 'Estrés', required: true, wellness: 'stress' },
      { id: 'mood', type: 'scale', label: 'Ánimo', required: true, wellness: 'mood' },
      { id: 'molestia', type: 'yesno', label: '¿Molestia o dolor nuevo?', required: true, followUp: '¿En qué zona?' },
      { id: 'cargas', type: 'choice', label: '¿Cómo te han parecido las cargas?', required: true, options: ['Muy ligeras', 'Bien', 'Muy duras'] },
      { id: 'peso', type: 'number', label: 'Peso corporal', unit: 'kg', required: false, special: 'weight' },
      { id: 'nota', type: 'text', label: '¿Algo que deba saber?', required: false },
    ],
  };
}

/* Plantilla guardada (o la de por defecto) limpia y con valores válidos. */
export function normalizeTemplate(raw) {
  const def = defaultCheckinTemplate();
  if (!raw || !Array.isArray(raw.questions)) return def;
  const day = Number.isInteger(Number(raw.dayOfWeek)) && Number(raw.dayOfWeek) >= 0 && Number(raw.dayOfWeek) <= 6 ? Number(raw.dayOfWeek) : DEFAULT_CHECKIN_DAY;
  const seen = new Set();
  const questions = raw.questions
    .filter(q => q && QUESTION_TYPES.some(t => t.value === q.type) && String(q.label || '').trim())
    .slice(0, MAX_QUESTIONS)
    .map((q, i) => {
      let id = String(q.id || `p${i + 1}`);
      while (seen.has(id)) id = `${id}_${i}`;
      seen.add(id);
      const out = { id, type: q.type, label: String(q.label).trim().slice(0, 120), required: q.required !== false && q.type !== 'text' && q.type !== 'number' ? true : !!q.required };
      if (q.type === 'scale' && q.wellness) out.wellness = q.wellness;
      if (q.type === 'yesno' && q.followUp) out.followUp = String(q.followUp).slice(0, 120);
      if (q.type === 'choice') out.options = (q.options || []).map(o => String(o).trim()).filter(Boolean).slice(0, 8);
      if (q.type === 'number') { out.unit = String(q.unit || '').slice(0, 10); if (q.special === 'weight') out.special = 'weight'; }
      return out;
    });
  return { dayOfWeek: day, questions };
}

/* Pantallas del check-in: primero el bienestar (las escalas marcadas con
   `wellness`), después el resto de preguntas en el orden de la plantilla. */
export function checkinScreens(template) {
  const wellness = template.questions.filter(q => q.type === 'scale' && q.wellness);
  const others = template.questions.filter(q => !(q.type === 'scale' && q.wellness));
  const screens = [];
  if (wellness.length) screens.push({ id: 'wellness', title: 'Bienestar', questions: wellness });
  if (others.length) screens.push({ id: 'rest', title: 'La semana', questions: others });
  return screens;
}

export const isAnswered = (q, value) => {
  if (q.type === 'yesno') return value && (value.answer === true || value.answer === false);
  if (q.type === 'number') return value !== undefined && value !== '' && value !== null && Number.isFinite(Number(value));
  if (q.type === 'text') return !!String(value || '').trim();
  return value !== undefined && value !== null && value !== '';
};

/* ¿Falta alguna pregunta obligatoria de estas? */
export const missingRequired = (questions, values) => questions.some(q => q.required && !isAnswered(q, values[q.id]));

/* De las respuestas del formulario al documento: { wellness, answers, weight }. */
export function buildCheckinPayload(template, values) {
  const wellness = {};
  const answers = [];
  let weight = null;
  template.questions.forEach(q => {
    const v = values[q.id];
    if (q.type === 'scale' && q.wellness) {
      if (isAnswered(q, v)) wellness[q.wellness] = Number(v);
      return;
    }
    if (!isAnswered(q, v)) return;
    const a = { id: q.id, label: q.label, type: q.type };
    if (q.type === 'yesno') {
      a.value = v.answer ? 'Sí' : 'No';
      if (v.answer && q.followUp && String(v.detail || '').trim()) a.detail = String(v.detail).trim().slice(0, MAX_TEXT);
    } else if (q.type === 'number') {
      a.value = Number(v);
      if (q.unit) a.unit = q.unit;
      if (q.special === 'weight') weight = Number(v);
    } else if (q.type === 'text') {
      a.value = String(v).trim().slice(0, MAX_TEXT);
    } else {
      a.value = q.type === 'scale' ? Number(v) : String(v);
    }
    answers.push(a);
  });
  return { wellness, answers, weight };
}

/* Resumen corto de un check-in para la tarjeta de Hoy. */
export function checkinSummary(checkin) {
  const parts = [];
  const ans = checkin.answers || [];
  const byId = (id) => ans.find(a => a.id === id);
  if (byId('semana')) parts.push(`Semana ${byId('semana').value}/5`);
  if (byId('plan')) parts.push(`Plan ${byId('plan').value}/5`);
  const pain = ans.find(a => a.type === 'yesno' && a.value === 'Sí');
  if (pain) parts.push(`${pain.label.replace(/[¿?]/g, '')}: sí${pain.detail ? ` (${pain.detail})` : ''}`);
  const loads = ans.find(a => a.type === 'choice');
  if (loads) parts.push(`${loads.label.replace(/[¿?]/g, '')}: ${loads.value}`);
  const note = ans.find(a => a.type === 'text');
  if (note) parts.push(`“${note.value}”`);
  return parts.join(' · ');
}
