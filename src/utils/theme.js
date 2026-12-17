/* Tema claro / oscuro de la vista del entrenador.
   Preferencia (claro | oscuro | auto) en localStorage; por defecto, claro.
   Se aplica con data-theme en <html>. El portal del deportista (/client)
   y los PDF se quedan siempre en claro. index.html trae una copia mínima
   de esta lógica para pintar el tema correcto antes del primer render. */

export const THEME_KEY = 'julit.tema';
export const THEME_OPTIONS = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'auto', label: 'Automático' },
];
const EVENT = 'julit:tema';

export function getThemePref() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'dark' || v === 'auto' ? v : 'light';
  } catch {
    return 'light';
  }
}

export function setThemePref(value) {
  try { localStorage.setItem(THEME_KEY, value); } catch { /* sin almacenamiento */ }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeTheme(cb) {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

function prefersDark() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/* Tema que se ve de verdad: dark o light. */
export function resolveTheme(pref, pathname = '') {
  if (pathname.startsWith('/client')) return 'light';
  if (pref === 'dark') return 'dark';
  if (pref === 'auto') return prefersDark() ? 'dark' : 'light';
  return 'light';
}

export function applyTheme(pref, pathname) {
  document.documentElement.setAttribute('data-theme', resolveTheme(pref, pathname));
}
