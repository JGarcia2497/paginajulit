/* Mensajes por WhatsApp y email (fase 11), sin servidor: la web solo abre
   wa.me o mailto con el texto ya escrito; no se envía nada sola.
   Plantillas editables en Ajustes › Catálogos › Plantillas de mensaje, con
   los huecos {nombre}, {sesión} y {día}. */

export const TEMPLATE_KEYS = ['sessionAssigned', 'sessionMissed', 'free'];

export const TEMPLATE_META = {
  sessionAssigned: { label: 'Sesión asignada', help: 'Al avisar de una sesión nueva.' },
  sessionMissed: { label: 'Sesión perdida', help: 'Desde las filas de Perdidas de Hoy.' },
  free: { label: 'Mensaje libre', help: 'Desde la ficha del cliente y el calendario.' },
};

export const DEFAULT_TEMPLATES = {
  sessionAssigned: 'Hola {nombre}, te he asignado la sesión «{sesión}» para el {día}. ¡Cualquier duda me dices!',
  sessionMissed: 'Hola {nombre}, vi que no hiciste la sesión «{sesión}» del {día}. ¿Qué tal estás? Si quieres la movemos a otro día.',
  free: 'Hola {nombre}, ',
};

export const PLACEHOLDERS = ['{nombre}', '{sesión}', '{día}'];

/* Plantillas con todo relleno: lo que falte o venga vacío usa el texto por defecto. */
export function normalizeTemplates(doc) {
  const out = {};
  TEMPLATE_KEYS.forEach(k => {
    const v = doc && typeof doc[k] === 'string' ? doc[k] : '';
    out[k] = v.trim() ? v : DEFAULT_TEMPLATES[k];
  });
  return out;
}

/* Sustituye los huecos. Sin dato, el hueco desaparece (sin llaves a la vista). */
export function fillTemplate(text, { nombre = '', sesion = '', dia = '' } = {}) {
  return String(text || '')
    .replace(/\{nombre\}/gi, nombre)
    .replace(/\{sesi[oó]n\}/gi, sesion)
    .replace(/\{d[ií]a\}/gi, dia);
}

/* Teléfono para wa.me: solo cifras, con prefijo de país. Sin prefijo se
   añade +34 (España). Devuelve '' si no hay un número usable. */
export function whatsappNumber(phone) {
  let raw = String(phone || '').trim();
  if (!raw) return '';
  let digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  const hasPrefix = digits.startsWith('+');
  digits = digits.replace(/\D/g, '');
  if (digits.length < 7) return '';
  return hasPrefix ? digits : `34${digits.replace(/^0+/, '')}`;
}

export const hasEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());

export function whatsappUrl(phone, text) {
  const n = whatsappNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : '';
}

export function mailtoUrl(email, text, subject = '') {
  if (!hasEmail(email)) return '';
  const q = [subject ? `subject=${encodeURIComponent(subject)}` : '', `body=${encodeURIComponent(text)}`].filter(Boolean).join('&');
  return `mailto:${String(email).trim()}?${q}`;
}
