/* Tipos de bloque del constructor de sesiones.
   Para añadir uno nuevo (p. ej. los de cardio de la fase 8) basta con
   añadirlo a esta lista: el menú "+ Añadir bloque debajo", la etiqueta de
   color del bloque, el portal y el PDF lo leen de aquí.
   - roundsLabel: cómo se llaman las repeticiones del bloque entero.
   - tone: colores de la etiqueta (texto/fondo con contraste AA). */
export const BLOCK_TYPES = [
  {
    id: 'preparation',
    label: 'Preparación',
    description: 'Movilidad y activación',
    defaultName: 'Preparación',
    defaultRounds: 1,
    roundsLabel: 'Vueltas',
    tone: { fg: '#065F46', bg: '#ECFDF5', border: '#A7F3D0' },
  },
  {
    id: 'strength_circuit',
    label: 'Fuerza · circuito',
    description: '2-3 ejercicios con vueltas',
    defaultName: 'Circuito de fuerza',
    defaultRounds: 3,
    roundsLabel: 'Vueltas',
    tone: { fg: '#3730A3', bg: '#EEF2FF', border: '#C7D2FE' },
  },
  {
    id: 'strength_single',
    label: 'Fuerza · ejercicio único',
    description: 'Series × reps × carga',
    defaultName: 'Fuerza',
    defaultRounds: 4,
    roundsLabel: 'Series',
    tone: { fg: '#9A3412', bg: '#FFF7ED', border: '#FED7AA' },
  },
  {
    id: 'free',
    label: 'Bloque libre',
    description: 'Sin formato fijo',
    defaultName: 'Bloque',
    defaultRounds: 1,
    roundsLabel: 'Series',
    tone: { fg: '#374151', bg: '#F3F4F6', border: '#E5E7EB' },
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

/* "3 series", "1 vuelta"... según el tipo de bloque. */
export function roundsText(block) {
  const n = Number(block?.rounds) || 1;
  const plural = getBlockType(block?.type).roundsLabel.toLowerCase(); // "series" | "vueltas"
  const singular = plural === 'vueltas' ? 'vuelta' : 'serie';
  return `${n} ${n === 1 ? singular : plural}`;
}
