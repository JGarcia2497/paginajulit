import { occurrenceText, occurrenceLabel } from './cycles.js';

/* Tipos de bloque del constructor de sesiones.
   Para añadir uno nuevo basta con
   añadirlo a esta lista: el menú "+ Añadir bloque debajo", la etiqueta de
   color del bloque, el portal y el PDF lo leen de aquí.
   - roundsLabel: cómo se llaman las repeticiones del bloque entero
     (siempre "Series", sea del tipo que sea).
   - tone: colores del tipo. Al ver un bloque (constructor, vista previa,
     portal y PDF) solo se usa `bar`: la barrita vertical de color junto al
     nombre, que va en gris oscuro sobre tarjeta blanca. `fg`/`bg`/`border`
     se usan en el menú de añadir bloque. El tipo como texto solo se ve al
     elegirlo.
   - nameBase + numbering: nombre automático del bloque nuevo ("Prep 1",
     "Bloque 2"...). Los tipos con el mismo `numbering` comparten la
     numeración (los dos de fuerza cuentan juntos como "Bloque N").
   - family: 'strength' | 'cardio' | 'mixed' | null. Decide el tipo de la
     sesión (Fuerza, Cardio o Mixto); Preparación y los bloques libres antiguos no cuentan.
   - layout: cómo se edita y se dibuja el bloque. 'continuous', 'intervals'
     y 'mixed' son los de cardio (ver utils/cardioZones.js); sin layout, el
     bloque de siempre (ejercicios con reps, carga y descanso).
   - cycle (fase 9): el bloque "Ciclo" no lleva ejercicios propios: guarda
     `cycleId` y, al asignar la sesión, el contenido concreto de la
     aparición que le toca al deportista (`cycleRef`: ciclo, aparición,
     semana y sesión). Su "serie" es el texto "Semana 2 · sesión A".
   - roundsWord: cómo se llaman sus repeticiones ("series"; en el mixto,
     "rondas", como en Hyrox). */
export const BLOCK_TYPES = [
  {
    id: 'preparation',
    label: 'Preparación',
    description: 'Movilidad y activación',
    defaultName: 'Preparación',
    nameBase: 'Prep',
    numbering: 'prep',
    defaultRounds: 1,
    roundsLabel: 'Series',
    family: null,
    tone: { fg: '#065F46', bg: '#ECFDF5', border: '#A7F3D0', bar: '#10B981' },
  },
  {
    id: 'strength_circuit',
    label: 'Fuerza · circuito',
    description: '2-3 ejercicios encadenados, por series',
    defaultName: 'Circuito de fuerza',
    nameBase: 'Bloque',
    numbering: 'fuerza',
    defaultRounds: 3,
    roundsLabel: 'Series',
    family: 'strength',
    tone: { fg: '#3730A3', bg: '#EEF2FF', border: '#C7D2FE', bar: '#6366F1' },
  },
  {
    id: 'strength_single',
    label: 'Fuerza · ejercicio único',
    description: 'Series × reps × carga',
    defaultName: 'Fuerza',
    nameBase: 'Bloque',
    numbering: 'fuerza',
    defaultRounds: 4,
    roundsLabel: 'Series',
    family: 'strength',
    tone: { fg: '#9A3412', bg: '#FFF7ED', border: '#FED7AA', bar: '#F97316' },
  },
  // ── Ciclo (fase 9) ──
  {
    id: 'cycle',
    label: 'Ciclo',
    description: 'Ejercicios de un ciclo, según la aparición',
    defaultName: 'Ciclo',
    nameBase: 'Ciclo',
    numbering: 'ciclo',
    defaultRounds: 1,
    roundsLabel: 'Series',
    family: 'strength',
    tone: { fg: '#075985', bg: '#F0F9FF', border: '#BAE6FD', bar: '#0EA5E9' },
  },
  // ── Cardio (fase 8) ──
  {
    id: 'cardio_continuous',
    label: 'Cardio continuo',
    description: 'Tiempo o distancia a una intensidad',
    defaultName: 'Cardio',
    nameBase: 'Cardio',
    numbering: 'cardio',
    defaultRounds: 1,
    roundsLabel: 'Series',
    family: 'cardio',
    layout: 'continuous',
    tone: { fg: '#115E59', bg: '#F0FDFA', border: '#99F6E4', bar: '#14B8A6' },
  },
  {
    id: 'intervals',
    label: 'Intervalos',
    description: 'Trabajo y recuperación, por series',
    defaultName: 'Intervalos',
    nameBase: 'Intervalos',
    numbering: 'intervalos',
    defaultRounds: 8,
    roundsLabel: 'Series',
    family: 'cardio',
    layout: 'intervals',
    tone: { fg: '#9A3412', bg: '#FFF7ED', border: '#FDBA74', bar: '#EA580C' },
  },
  {
    id: 'mixed',
    label: 'Mixto tipo Hyrox',
    description: 'Estaciones de cardio y fuerza',
    defaultName: 'Mixto',
    nameBase: 'Mixto',
    numbering: 'mixto',
    defaultRounds: 3,
    roundsLabel: 'Rondas',
    roundsWord: ['ronda', 'rondas'],
    family: 'mixed',
    layout: 'mixed',
    tone: { fg: '#5B21B6', bg: '#F5F3FF', border: '#DDD6FE', bar: '#8B5CF6' },
  },
];

/* Tipo interno solo para las sesiones guardadas con "Bloque libre" (o sin
   tipo): se abren y se editan igual, pero NO está en BLOCK_TYPES, así que no
   se ofrece al crear bloques nuevos. */
export const LEGACY_BLOCK_TYPES = [
  {
    id: 'free',
    label: 'Bloque libre',
    description: 'Sin formato fijo',
    defaultName: 'Bloque',
    nameBase: 'Libre',
    numbering: 'libre',
    defaultRounds: 1,
    roundsLabel: 'Series',
    family: null,
    tone: { fg: '#374151', bg: '#F3F4F6', border: '#E5E7EB', bar: '#9CA3AF' },
  },
];

const BY_ID = new Map([...BLOCK_TYPES, ...LEGACY_BLOCK_TYPES].map(t => [t.id, t]));

/* Los bloques guardados antes de que existieran los tipos no tienen `type`
   (o lo tienen "free"): se tratan con el tipo interno de los bloques libres. */
export function getBlockType(typeId) {
  return BY_ID.get(typeId) || BY_ID.get('free');
}

/* Texto del objetivo de intensidad de un ejercicio ("RPE 8", "RIR 2") o ''. */
export function formatIntensity(ex) {
  const type = ex?.intensityType;
  const value = ex?.intensityValue;
  if (!type || value === null || value === undefined || value === '') return '';
  return `${type === 'rir' ? 'RIR' : 'RPE'} ${String(value).replace('.', ',')}`;
}

/* "3 series", "1 serie": las repeticiones del bloque entero se llaman
   series (nunca vueltas). Única excepción, el mixto tipo Hyrox: "rondas".
   En AMRAP y EMOM no hay número fijo: el formato y su tiempo. */
export function roundsText(block) {
  const n = Number(block?.rounds) || 1;
  const type = getBlockType(block?.type);
  // Bloque de ciclo: "Semana 2 · sesión A" (o, en la plantilla, la aparición de ejemplo).
  if (type.id === 'cycle') {
    const r = block?.cycleRef;
    if (r?.week) return occurrenceText(r.week, r.session);
    return `Aparición de ejemplo: ${block?.exampleLabel || occurrenceLabel(1, 0)}`;
  }
  if (type.layout === 'mixed') {
    const f = block?.mixed?.format;
    const min = Number(block?.mixed?.durationMin) || 0;
    if (f === 'amrap' || f === 'emom') return `${f.toUpperCase()}${min ? ` ${min} min` : ''}`;
  }
  const [one, many] = type.roundsWord || ['serie', 'series'];
  return `${n} ${n === 1 ? one : many}`;
}

/* ── Tipo de sesión: Fuerza, Cardio o Mixto ──
   Lo elige el entrenador en el constructor (campo `kindOverride` de la
   sesión); si no lo ha elegido, se calcula según los bloques, sin contar
   Preparación (calentamiento) ni los antiguos sin tipo:
   - Solo bloques de cardio (con o sin preparación) → Cardio.
   - Cardio y/o Mixto son la mitad o más de los bloques → Mixto.
   - Si no (predomina la fuerza, aunque acabe con cardio o Hyrox) → Fuerza.
   Las sesiones antiguas sin bloques de cardio son Fuerza. */
export const SESSION_KINDS = {
  strength: { id: 'strength', label: 'Fuerza', color: '#DC2626' },
  mixed: { id: 'mixed', label: 'Mixto', color: '#2563EB' },
  cardio: { id: 'cardio', label: 'Cardio', color: '#16A34A' },
};

export function autoSessionKind(blocks) {
  const fams = (blocks || []).map(b => getBlockType(b?.type).family).filter(Boolean);
  if (fams.length === 0) return 'strength';
  if (fams.every(f => f === 'cardio')) return 'cardio';
  const notStrength = fams.filter(f => f !== 'strength').length;
  return notStrength * 2 >= fams.length ? 'mixed' : 'strength';
}

/* `override`: el valor elegido a mano ('strength' | 'mixed' | 'cardio') o vacío. */
export function sessionKind(blocks, override) {
  return SESSION_KINDS[override] ? override : autoSessionKind(blocks);
}

/** ¿El bloque es de cardio (continuo, intervalos o mixto)? */
export function isCardioBlock(block) {
  return !!getBlockType(block?.type).layout;
}

/* Colores del tipo de un bloque como variables CSS (--type-bar para la
   barrita junto al nombre; --type-fg/bg/border por si hacen falta). */
export function blockToneVars(typeId) {
  const { tone } = getBlockType(typeId);
  return { '--type-fg': tone.fg, '--type-bg': tone.bg, '--type-border': tone.border, '--type-bar': tone.bar };
}

const escapeRe = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* Si `name` es un nombre automático ("Prep 3", "Bloque 2"), su número; si no, null. */
export function autoNameNumber(name, typeId) {
  const base = getBlockType(typeId).nameBase;
  const m = String(name || '').trim().match(new RegExp(`^${escapeRe(base)} (\\d+)$`, 'i'));
  return m ? Number(m[1]) : null;
}

/* Siguiente nombre automático libre para un bloque de `typeId` dentro de la
   sesión: el número más bajo que no use ya ningún bloque de su numeración
   (si hay "Bloque 1" y "Bloque 2", el nuevo es "Bloque 3", se inserte donde
   se inserte). `ignoreId`: bloque que no cuenta (el que se está cambiando). */
export function nextBlockName(blocks, typeId, ignoreId = null) {
  const type = getBlockType(typeId);
  const used = new Set();
  (blocks || []).forEach(b => {
    if (ignoreId && b.id === ignoreId) return;
    if (getBlockType(b.type).numbering !== type.numbering) return;
    const n = autoNameNumber(b.name, b.type);
    if (n) used.add(n);
  });
  let n = 1;
  while (used.has(n)) n += 1;
  return `${type.nameBase} ${n}`;
}
