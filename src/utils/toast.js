// Avisos breves (toast) para toda la app, en lugar de alert().
// Se pueden lanzar desde cualquier sitio, también fuera de componentes:
//   toast.success('Entrenamiento guardado');
//   toast.error('No se ha podido guardar: ...');
// Los pinta <Toaster /> (src/components/Toaster.jsx), montado una sola vez,
// dentro de regiones aria-live para que los lectores de pantalla los anuncien.

let nextId = 1;
let toasts = [];
const listeners = new Set();

function emit() {
  for (const l of listeners) l(toasts);
}

export function dismissToast(id) {
  toasts = toasts.filter(t => t.id !== id);
  emit();
}

// opts.action = { label, onClick }: un botón en el aviso (p. ej. "Deshacer").
// Con acción el aviso dura más, para dar tiempo a pulsarlo.
function show(type, message, { duration, action } = {}) {
  const id = nextId++;
  // Los errores se quedan más tiempo: hay que leerlos.
  const ms = duration ?? (type === 'error' ? 7000 : action ? 7000 : 3500);
  toasts = [...toasts, { id, type, message: String(message || ''), action: action || null }].slice(-4);
  emit();
  if (ms > 0) setTimeout(() => dismissToast(id), ms);
  return id;
}

export const toast = {
  success: (msg, opts) => show('success', msg, opts),
  error: (msg, opts) => show('error', msg, opts),
  info: (msg, opts) => show('info', msg, opts),
};

export function subscribeToasts(listener) {
  listeners.add(listener);
  listener(toasts);
  return () => listeners.delete(listener);
}
