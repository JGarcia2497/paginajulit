import { toDateKey } from '../utils/dateUtils';

/* "¿Cómo te encuentras hoy?" del portal (fase 14): una pregunta de un toque al
   abrir la sesión. `value`: undefined = sin preguntar, null = saltada, 1-5. No
   bloquea nada. Lo contestado se recuerda en el móvil durante el día, por si
   se cierra la sesión sin guardar, y no se vuelve a preguntar. */
const storeKey = (assignmentId) => `julit.bienestar.${assignmentId}`;

export function rememberWellbeing(assignmentId, value) {
  try { localStorage.setItem(storeKey(assignmentId), JSON.stringify({ day: toDateKey(new Date()), value })); } catch { /* sin almacenamiento */ }
}
export function recallWellbeing(assignmentId) {
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey(assignmentId)) || 'null');
    return saved?.day === toDateKey(new Date()) ? saved.value : undefined;
  } catch { return undefined; }
}
export function forgetWellbeing(assignmentId) {
  try { localStorage.removeItem(storeKey(assignmentId)); } catch { /* sin almacenamiento */ }
}

export default function WellbeingQuestion({ value, onChange }) {
  if (value === null) return null;
  if (value !== undefined) {
    return (
      <p className="cp__wb cp__wb--done">
        <span>Hoy te encuentras: <strong>{value} de 5</strong></span>
        <button type="button" className="cp__wb-link" onClick={() => onChange(undefined)}>Cambiar</button>
      </p>
    );
  }
  return (
    <section className="cp__wb" aria-labelledby="wb-question">
      <div className="cp__wb-head">
        <h3 id="wb-question" className="cp__wb-title">¿Cómo te encuentras hoy?</h3>
        <button type="button" className="cp__wb-link" onClick={() => onChange(null)}>Saltar</button>
      </div>
      <div className="cp__rating-picker" role="group" aria-labelledby="wb-question">
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" className="cp__rating-btn" onClick={() => onChange(n)}
            aria-label={n === 1 ? '1, muy mal' : n === 5 ? '5, muy bien' : String(n)}>{n}</button>
        ))}
      </div>
      <div className="cp__wb-ends" aria-hidden="true"><span>Muy mal</span><span>Muy bien</span></div>
    </section>
  );
}
