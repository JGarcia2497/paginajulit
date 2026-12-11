/* Tipos de bloque del constructor de sesiones.
   Para añadir uno nuevo (p. ej. los de cardio de la fase 8) basta con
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
     numeración (los dos de fuerza cuentan juntos como "Bloque N"). */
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
    tone: { fg: '#9A3412', bg: '#FFF7ED', border: '#FED7AA', bar: '#F97316' },
  },
  {
    id: 'free',
    label: 'Bloque libre',
    description: 'Sin formato fijo',
    defaultName: 'Bloque',
    nameBase: 'Libre',
    numbering: 'libre',
    defaultRounds: 1,
    roundsLabel: 'Series',
    tone: { fg: '#374151', bg: '#F3F4F6', border: '#E5E7EB', bar: '#9CA3AF' },
  },
];

const BY_ID = new Map(BLOCK_TYPES.map(t => [t.id, t]));

/* Los bloques guardados antes de que existieran los tipos no tienen `type`:
   se tratan como "Bloque libre". */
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
   siempre series, sea del tipo que sea. */
export function roundsText(block) {
  const n = Number(block?.rounds) || 1;
  return `${n} ${n === 1 ? 'serie' : 'series'}`;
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
