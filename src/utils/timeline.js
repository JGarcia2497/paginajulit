import { mondayOf } from './programSessions';
import { savedAssessments } from './assessments';
import { discomfortSummary, hasDiscomfort } from './workoutResult';
import { clientStateLabel } from './clientState';

/* Línea de tiempo del cliente (fase 12 · parte 2). Funciones puras: los hitos
   salen de datos que ya existen (nada se copia). Cada hito:
   { id, type, date: 'YYYY-MM-DD', text, ref } ordenados del más reciente al
   más antiguo. `ref` es lo que hace falta para abrir lo que corresponde. */

export const TIMELINE_TYPES = [
  { value: 'alta', label: 'Alta', color: 'var(--gray-400)' },
  { value: 'estado', label: 'Estado', color: 'var(--gray-500)' },
  { value: 'programa', label: 'Programas', color: 'var(--accent)' },
  { value: 'valoracion', label: 'Valoraciones', color: 'var(--green)' },
  { value: 'test', label: 'Tests', color: 'var(--orange)' },
  { value: 'marca', label: 'Marcas', color: 'var(--purple)' },
  { value: 'molestia', label: 'Molestias', color: 'var(--red)' },
  { value: 'objetivo', label: 'Objetivos', color: 'var(--gold)' },
];
export const timelineColor = (type) => TIMELINE_TYPES.find(t => t.value === type)?.color || 'var(--gray-400)';

const day = (v) => {
  const s = String(v || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
};
const nf = new Intl.NumberFormat('es', { maximumFractionDigits: 2 });

function programEnd(pa, program) {
  if (pa.endDate) return day(pa.endDate);
  const monday = mondayOf(pa.startDate);
  if (!monday) return '';
  const [y, m, d] = monday.split('-').map(Number);
  const end = new Date(y, m - 1, d + Number(program?.durationWeeks || 1) * 7 - 1);
  return `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
}

/** Hitos de cada tipo (sin ordenar entre tipos). */
export function buildTimeline({ client, programAssignments = [], programs = [], assessments = [], testResults = [], definitions = [], marks = [], results = [], goals = [], todayKey }) {
  const items = [];
  const add = (type, id, date, text, ref = null) => { if (date) items.push({ id: `${type}-${id}`, type, date, text, ref }); };

  add('alta', 'alta', day(client?.createdAt), 'Alta del cliente');

  (Array.isArray(client?.clientStateLog) ? client.clientStateLog : []).forEach((e, i) => {
    const label = clientStateLabel({ clientState: e?.state });
    add('estado', i, day(e?.date), e?.state === 'active' ? 'Vuelve a estar Activo' : `Pasa a ${label}`);
  });

  programAssignments.forEach(pa => {
    const program = programs.find(p => String(p.id) === String(pa.programId));
    const name = program?.name || 'Programa';
    const start = day(pa.startDate);
    add('programa', `${pa.id}-ini`, start, `Empieza el programa «${name}»`, { program, assignment: pa });
    const end = programEnd(pa, program);
    if (end && start && end >= start && end <= todayKey) add('programa', `${pa.id}-fin`, end, `Termina el programa «${name}»`, { program, assignment: pa });
  });

  savedAssessments(assessments).forEach(a => add('valoracion', a.id, day(a.date) || day(a.savedAt), 'Valoración guardada', { assessment: a }));

  const defById = new Map(definitions.map(d => [String(d.id), d]));
  testResults.forEach(r => {
    const def = defById.get(String(r.testDefinitionId));
    const value = Number(r.numericValue);
    if (!def || !Number.isFinite(value)) return;
    const unit = r.unit || def.defaultUnit || def.unit || '';
    add('test', r.id, day(r.performedAt) || day(r.createdAt), `${def.name}: ${nf.format(value)}${unit ? ` ${unit}` : ''}`, { definitionId: String(def.id) });
  });

  // Marcas anotadas (las de un test de 1RM ya salen como test). Récord = supera todas las anteriores del ejercicio.
  const manual = marks.filter(m => m.source !== 'test' && Number(m.value) > 0 && day(m.date));
  const byEx = new Map();
  manual.forEach(m => { const k = String(m.exerciseId); byEx.set(k, [...(byEx.get(k) || []), m]); });
  byEx.forEach(list => {
    const sorted = [...list].sort((a, b) => day(a.date).localeCompare(day(b.date)) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    let best = 0;
    sorted.forEach(m => {
      const v = Number(m.value);
      const record = v > best;
      best = Math.max(best, v);
      add('marca', m.id, day(m.date), `${record && sorted.length > 1 ? 'Nuevo récord' : 'Nueva marca'} · ${m.exerciseName || 'Ejercicio'} ${nf.format(v)} kg`, { exerciseId: String(m.exerciseId) });
    });
  });

  results.filter(hasDiscomfort).forEach(r => add('molestia', r.id, day(r.performedAt) || day(r.createdAt), `Molestia · ${discomfortSummary(r)}`, { result: r }));

  goals.filter(g => g.status === 'achieved' && day(g.achievedAt)).forEach(g => add('objetivo', g.id, day(g.achievedAt), `Objetivo conseguido · ${g.title}`, { goal: g }));

  return items.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

/** Los `n` más recientes de cada tipo, juntos y ordenados por fecha. */
export function latestPerType(items, n = 8) {
  const seen = new Map();
  return items.filter(it => { const c = (seen.get(it.type) || 0) + 1; seen.set(it.type, c); return c <= n; });
}

/** Cambio de estado para guardar en clientStateLog (lista { date, state }, máx. 200). */
export const appendStateLog = (log, state, date) => [...(Array.isArray(log) ? log : []), { date, state }].slice(-200);

/** Los hitos que abren algo; el resto (alta, cambios de estado) son solo texto. */
export const isOpenable = (it) => ['programa', 'valoracion', 'test', 'marca', 'molestia', 'objetivo'].includes(it.type) && !!it.ref;
