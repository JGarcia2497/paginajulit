/* Cardio: zonas de intensidad, dosis (tiempo o distancia) y la franja de
   barras por zonas. Lo usan el constructor, la vista previa, el portal del
   deportista y el PDF, así que todo sale de aquí (colores incluidos).

   Datos que guarda un ejercicio de cardio dentro de un bloque:
   - doseUnit: 'min' | 's' | 'km' | 'm'   y doseValue (número o null)
   - cardioIntensityType: '' | 'zone' | 'hrmax' | 'pace' | 'watts' | 'rpe' | 'rir'
     y cardioIntensityValue (número; el ritmo es texto, p. ej. "5:00")
   - cadence (número o null), solo si el ejercicio la prescribe. */

// Z1 azul claro, Z2 turquesa, Z3 amarillo, Z4 naranja, Z5 rojo. `height`:
// alto de la barra en la franja (fracción de 48 px).
export const ZONES = [
  { id: 1, label: 'Z1', name: 'Muy suave', color: '#93C5FD', height: 0.28 },
  { id: 2, label: 'Z2', name: 'Suave', color: '#2DD4BF', height: 0.45 },
  { id: 3, label: 'Z3', name: 'Moderada', color: '#FACC15', height: 0.62 },
  { id: 4, label: 'Z4', name: 'Fuerte', color: '#FB923C', height: 0.8 },
  { id: 5, label: 'Z5', name: 'Máxima', color: '#EF4444', height: 1 },
];
// Estaciones de un bloque mixto: una barrita pequeña del color de su clase
// (mismos colores que los tipos de bloque Cardio y Fuerza).
export const STATION_KINDS = {
  cardio: { label: 'Cardio', color: '#14B8A6' },
  strength: { label: 'Fuerza', color: '#6366F1' },
};
export function stationKind(ex) {
  return ex?.kind === 'cardio' ? STATION_KINDS.cardio : STATION_KINDS.strength;
}
export const ZONE_STRIP_HEIGHT = 48; // px

export function zoneById(id) {
  return ZONES.find(z => z.id === Number(id)) || null;
}

/* Unidades de la dosis. Tiempo en minutos o segundos; distancia en km o m. */
export const DOSE_UNITS = [
  { id: 'min', label: 'min', kind: 'time' },
  { id: 's', label: 's', kind: 'time' },
  { id: 'km', label: 'km', kind: 'distance' },
  { id: 'm', label: 'm', kind: 'distance' },
];

/* Formas de dar la intensidad de cardio. `rir` solo en estaciones de fuerza
   de un bloque mixto (ahí van RPE o RIR, como en los bloques de fuerza). */
export const CARDIO_INTENSITY_TYPES = [
  { id: 'zone', label: 'Zona', placeholder: '2' },
  { id: 'hrmax', label: '% FC máx', placeholder: '75' },
  { id: 'pace', label: 'Ritmo', placeholder: '5:00' },
  { id: 'watts', label: 'Vatios', placeholder: '200' },
  { id: 'rpe', label: 'RPE', placeholder: '7' },
];

const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const fmtNum = (n) => String(Math.round(n * 100) / 100).replace('.', ',');

/** "20 min", "30 s", "5 km", "400 m" o '' */
export function formatDose(unit, value) {
  const n = num(value);
  if (n === null) return '';
  return `${fmtNum(n)} ${DOSE_UNITS.find(u => u.id === unit)?.label || 'min'}`;
}

/** Segundos de una dosis de tiempo (null si es distancia o está vacía). */
export function doseSeconds(unit, value) {
  const n = num(value);
  if (n === null) return null;
  if (unit === 's') return n;
  if (unit === 'min' || !unit) return n * 60;
  return null;
}

/** Metros de una dosis de distancia (null si es tiempo o está vacía). */
export function doseMeters(unit, value) {
  const n = num(value);
  if (n === null) return null;
  if (unit === 'km') return n * 1000;
  if (unit === 'm') return n;
  return null;
}

/** "Z2", "75 % FC máx", "Ritmo 5:00", "200 W", "RPE 7", "RIR 2" o '' */
export function formatCardioIntensity(type, value) {
  if (!type || value === null || value === undefined || value === '') return '';
  const v = String(value).replace('.', ',');
  switch (type) {
    case 'zone': return `Z${v}`;
    case 'hrmax': return `${v} % FC máx`;
    case 'pace': return `Ritmo ${v}`;
    case 'watts': return `${v} W`;
    case 'rpe': return `RPE ${v}`;
    case 'rir': return `RIR ${v}`;
    default: return v;
  }
}

/** Zona (1-5) de una intensidad, o null si no se puede saber (ritmo y
 *  vatios dependen de cada deportista). */
export function zoneOf(type, value) {
  const n = num(value);
  if (n === null) return null;
  if (type === 'zone') return Math.min(5, Math.max(1, Math.round(n)));
  if (type === 'hrmax') return n < 60 ? 1 : n < 70 ? 2 : n < 80 ? 3 : n < 90 ? 4 : 5;
  if (type === 'rpe') return n <= 3 ? 1 : n <= 5 ? 2 : n <= 7 ? 3 : n <= 8 ? 4 : 5;
  return null;
}

/** "45 s", "12 min", "1 h 05 min" */
export function formatDuration(seconds) {
  const s = Math.round(Number(seconds) || 0);
  if (s < 60) return `${s} s`;
  const totalMin = Math.round(s / 60);
  if (totalMin < 60) {
    const rest = s % 60;
    return rest && s < 600 ? `${Math.floor(s / 60)} min ${rest} s` : `${totalMin} min`;
  }
  const h = Math.floor(totalMin / 60);
  return `${h} h ${String(totalMin % 60).padStart(2, '0')} min`;
}

/** "400 m", "5,2 km" */
export function formatMeters(m) {
  const n = Number(m) || 0;
  return n >= 1000 ? `${fmtNum(n / 1000)} km` : `${fmtNum(n)} m`;
}

/* ── Un ejercicio de cardio dentro de un bloque ── */

/** ¿Esta entrada del bloque es de cardio? (lo marca el constructor al
 *  añadirla; las sesiones antiguas no lo tienen y son de fuerza). */
export function isCardioEntry(ex) {
  return ex?.kind === 'cardio';
}

export function entryDoseText(ex) {
  return formatDose(ex?.doseUnit, ex?.doseValue);
}

export function entryIntensityText(ex) {
  return formatCardioIntensity(ex?.cardioIntensityType, ex?.cardioIntensityValue);
}

export function cadenceText(ex) {
  const n = num(ex?.cadence);
  return n === null ? '' : `${fmtNum(n)} rpm`;
}

/* ── Bloques de cardio ── */

export const DEFAULT_INTERVALS = {
  workUnit: 'min', workValue: 1, workIntensityType: 'zone', workIntensityValue: 5,
  recUnit: 'min', recValue: 1, recIntensityType: 'zone', recIntensityValue: 1,
  warmupMin: 10, cooldownMin: 5,
};

export const MIXED_FORMATS = [
  { id: 'rounds', label: 'Por rondas' },
  { id: 'time', label: 'Por tiempo' },
  { id: 'amrap', label: 'AMRAP' },
  { id: 'emom', label: 'EMOM' },
];

export const DEFAULT_MIXED = { format: 'rounds', durationMin: null, restSec: 60 };

/* Cardio continuo: calentamiento y vuelta a la calma opcionales (minutos),
   antes y después de los ejercicios. Van en `block.continuous`. */
export function normalizeContinuous(cfg) {
  const c = cfg || {};
  return {
    warmupMin: num(c.warmupMin),
    workUnit: DOSE_UNITS.some(u => u.id === c.workUnit) ? c.workUnit : 'min',
    workValue: num(c.workValue),
    workIntensityType: c.workIntensityType || '',
    workIntensityValue: c.workIntensityValue ?? null,
    cooldownMin: num(c.cooldownMin),
  };
}

/** Dosis e intensidad de un ejercicio del cardio continuo: las del bloque
 *  ("Trabajo"), o las del propio ejercicio en las sesiones antiguas. */
export function continuousEntry(block, ex) {
  const c = normalizeContinuous(block?.continuous);
  if (c.workValue !== null && c.workValue > 0) {
    return { doseUnit: c.workUnit, doseValue: c.workValue, cardioIntensityType: c.workIntensityType, cardioIntensityValue: c.workIntensityValue };
  }
  return ex;
}

/** Lo que dura una serie del cardio continuo (suma de sus ejercicios):
 *  segundos y metros, según la dosis de cada uno. */
export function continuousWork(block) {
  let seconds = 0;
  let meters = 0;
  (block?.exercises || []).filter(isCardioEntry).forEach(ex => {
    const e = continuousEntry(block, ex);
    const s = doseSeconds(e.doseUnit, e.doseValue);
    const m = doseMeters(e.doseUnit, e.doseValue);
    if (s !== null) seconds += s;
    if (m !== null) meters += m;
  });
  return { seconds, meters };
}

function totalsText({ seconds, meters }, approx) {
  const parts = [];
  if (seconds) parts.push(formatDuration(seconds));
  if (meters) parts.push(formatMeters(meters));
  return parts.length ? `${approx ? '≈ ' : ''}${parts.join(' + ')}` : '';
}

/** Trabajo de una serie: "30 min" */
export function continuousWorkText(block) {
  return totalsText(continuousWork(block), false);
}

/** Parte principal (todas las series): "60 min" */
export function continuousMainText(block) {
  const n = Number(block?.rounds) || 1;
  const w = continuousWork(block);
  return totalsText({ seconds: w.seconds * n, meters: w.meters * n }, false);
}

/** Total del bloque con calentamiento y vuelta a la calma: "≈ 75 min" */
export function continuousTotalText(block) {
  const c = normalizeContinuous(block?.continuous);
  const n = Number(block?.rounds) || 1;
  const w = continuousWork(block);
  return totalsText({
    seconds: w.seconds * n + ((c.warmupMin || 0) + (c.cooldownMin || 0)) * 60,
    meters: w.meters * n
  }, true);
}

/** Líneas de estructura del cardio continuo (calentamiento y vuelta a la calma). */
export function continuousStructureLines(block) {
  const c = normalizeContinuous(block?.continuous);
  const lines = [];
  if (c.warmupMin) lines.push(`Calentamiento ${formatDuration(c.warmupMin * 60)}`);
  if (c.cooldownMin) lines.push(`Vuelta a la calma ${formatDuration(c.cooldownMin * 60)}`);
  const total = continuousTotalText(block);
  if (lines.length && total) lines.push(`Total ${total}`);
  return lines;
}

export function normalizeIntervals(cfg) {
  const c = { ...DEFAULT_INTERVALS, ...(cfg || {}) };
  return {
    workUnit: DOSE_UNITS.some(u => u.id === c.workUnit) ? c.workUnit : 'min',
    workValue: num(c.workValue),
    workIntensityType: c.workIntensityType || '',
    workIntensityValue: c.workIntensityValue ?? null,
    recUnit: DOSE_UNITS.some(u => u.id === c.recUnit) ? c.recUnit : 'min',
    recValue: num(c.recValue),
    recIntensityType: c.recIntensityType || '',
    recIntensityValue: c.recIntensityValue ?? null,
    warmupMin: num(c.warmupMin),
    cooldownMin: num(c.cooldownMin),
  };
}

export function normalizeMixed(cfg) {
  const c = { ...DEFAULT_MIXED, ...(cfg || {}) };
  return {
    format: MIXED_FORMATS.some(f => f.id === c.format) ? c.format : 'rounds',
    durationMin: num(c.durationMin),
    restSec: num(c.restSec),
  };
}

/** ¿El bloque mixto se cuenta por rondas? (AMRAP y EMOM van por tiempo) */
export function mixedUsesRounds(mixed) {
  const f = mixed?.format || 'rounds';
  return f === 'rounds' || f === 'time';
}

const series = (n) => `${n} ${n === 1 ? 'serie' : 'series'}`;
const rondas = (n) => `${n} ${n === 1 ? 'ronda' : 'rondas'}`;

/** Total estimado de un bloque de intervalos: segundos (lo que se puede
 *  saber) y metros (los tramos por distancia). */
export function intervalTotals(block) {
  const c = normalizeIntervals(block?.intervals);
  const n = Number(block?.rounds) || 1;
  let seconds = ((c.warmupMin || 0) + (c.cooldownMin || 0)) * 60;
  let meters = 0;
  [[c.workUnit, c.workValue], [c.recUnit, c.recValue]].forEach(([u, v]) => {
    const s = doseSeconds(u, v);
    const m = doseMeters(u, v);
    if (s !== null) seconds += s * n;
    if (m !== null) meters += m * n;
  });
  return { seconds, meters };
}

/** "≈ 23 min" o "≈ 15 min + 3,2 km" */
export function intervalTotalText(block) {
  const { seconds, meters } = intervalTotals(block);
  const parts = [];
  if (seconds) parts.push(formatDuration(seconds));
  if (meters) parts.push(formatMeters(meters));
  return parts.length ? `≈ ${parts.join(' + ')}` : '';
}

/** Trabajo o recuperación: "1 min Z5" */
function intervalPart(unit, value, iType, iValue) {
  return [formatDose(unit, value), formatCardioIntensity(iType, iValue)].filter(Boolean).join(' ');
}

/** Estructura de un bloque de intervalos en líneas cortas, igual en el
 *  portal, la vista previa y el PDF. */
export function intervalStructureLines(block) {
  const c = normalizeIntervals(block?.intervals);
  const n = Number(block?.rounds) || 1;
  const work = intervalPart(c.workUnit, c.workValue, c.workIntensityType, c.workIntensityValue) || '—';
  const rec = intervalPart(c.recUnit, c.recValue, c.recIntensityType, c.recIntensityValue);
  const lines = [];
  if (c.warmupMin) lines.push(`Calentamiento ${formatDuration(c.warmupMin * 60)}`);
  lines.push(`${series(n)} × ${work}${rec ? ` · recuperación ${rec}` : ''}`);
  if (c.cooldownMin) lines.push(`Vuelta a la calma ${formatDuration(c.cooldownMin * 60)}`);
  return lines;
}

/** Explicación escrita del formato de un bloque mixto (para el desplegable
 *  de la app y el texto fijo del PDF). */
export function mixedFormatHelp(block) {
  const m = normalizeMixed(block?.mixed);
  const min = m.durationMin ? formatDuration(m.durationMin * 60) : '';
  if (m.format === 'time') {
    return `Por tiempo: haces todas las estaciones, en orden, las veces que indican las rondas, y el objetivo es terminar lo más rápido posible${min ? ` (límite de ${min})` : ''}. Anota cuánto has tardado.`;
  }
  if (m.format === 'amrap') {
    return `AMRAP (tantas rondas como puedas): durante ${min || 'el tiempo indicado'} repites el circuito de estaciones todas las veces que puedas, sin parar el reloj. Al final cuenta las rondas completas y las repeticiones de la ronda en curso.`;
  }
  if (m.format === 'emom') {
    return `EMOM (cada minuto en el minuto): durante ${min || 'el tiempo indicado'}, al empezar cada minuto haces el trabajo que toca y descansas lo que te sobre hasta el siguiente minuto. Si no te da tiempo a terminar, baja la carga.`;
  }
  return `Por rondas: haces todas las estaciones en orden y eso es una ronda. Repites las rondas indicadas${m.restSec ? `, con ${formatDuration(m.restSec)} de descanso entre rondas` : ''}.`;
}

/** "Por rondas · 3 rondas · descanso 60 s", "AMRAP 20 min"... */
export function mixedStructureText(block) {
  const m = normalizeMixed(block?.mixed);
  const n = Number(block?.rounds) || 1;
  const parts = [];
  if (m.format === 'rounds') parts.push(`Por rondas · ${rondas(n)}`);
  if (m.format === 'time') parts.push(`Por tiempo · ${rondas(n)}${m.durationMin ? ` · límite ${formatDuration(m.durationMin * 60)}` : ''}`);
  if (m.format === 'amrap') parts.push(`AMRAP${m.durationMin ? ` ${formatDuration(m.durationMin * 60)}` : ''}`);
  if (m.format === 'emom') parts.push(`EMOM${m.durationMin ? ` ${formatDuration(m.durationMin * 60)}` : ''}`);
  if (m.restSec && mixedUsesRounds(m)) parts.push(`descanso ${formatDuration(m.restSec)}`);
  return parts.join(' · ');
}

/* ── Franja por zonas ──
   Lista de tramos { seconds, zone (1-5 o null), color, height, label }. El
   ancho de cada tramo es proporcional a su tiempo; si va por distancia se
   estima a 4 min/km solo para dibujar. Sin intensidad conocida: trabajo de
   intervalos Z4, recuperación y calentamiento Z1, continuo Z2. */
const PACE_SEC_PER_M = 0.24;
const MAX_REPEATS = 30;

function segment(seconds, zone, label) {
  const z = zoneById(zone);
  return {
    seconds: Math.max(1, seconds || 0),
    zone: z ? z.id : null,
    color: z ? z.color : '#D1D5DB',
    height: z ? z.height : 0.35,
    label,
  };
}

function entrySeconds(unit, value, fallback = 60) {
  const s = doseSeconds(unit, value);
  if (s !== null) return s;
  const m = doseMeters(unit, value);
  if (m !== null) return m * PACE_SEC_PER_M;
  return fallback;
}

export function blockZoneSegments(block) {
  const layout = blockLayoutOf(block?.type);
  const n = Math.min(MAX_REPEATS, Number(block?.rounds) || 1);
  const out = [];

  if (layout === 'intervals') {
    const c = normalizeIntervals(block.intervals);
    if (c.warmupMin) out.push(segment(c.warmupMin * 60, 1, `Calentamiento · ${formatDuration(c.warmupMin * 60)}`));
    const wZone = zoneOf(c.workIntensityType, c.workIntensityValue) || 4;
    const rZone = zoneOf(c.recIntensityType, c.recIntensityValue) || 1;
    const wText = intervalPart(c.workUnit, c.workValue, c.workIntensityType, c.workIntensityValue);
    const rText = intervalPart(c.recUnit, c.recValue, c.recIntensityType, c.recIntensityValue);
    const hasRec = c.recValue !== null && c.recValue > 0;
    for (let i = 1; i <= n; i++) {
      out.push(segment(entrySeconds(c.workUnit, c.workValue), wZone, `Serie ${i} · trabajo ${wText}`));
      if (hasRec) out.push(segment(entrySeconds(c.recUnit, c.recValue), rZone, `Serie ${i} · recuperación ${rText}`));
    }
    if (c.cooldownMin) out.push(segment(c.cooldownMin * 60, 1, `Vuelta a la calma · ${formatDuration(c.cooldownMin * 60)}`));
    return out;
  }

  if (layout === 'continuous') {
    const entries = (block.exercises || []).filter(isCardioEntry);
    const warm = normalizeContinuous(block.continuous).warmupMin;
    if (warm) out.push(segment(warm * 60, 1, `Calentamiento · ${formatDuration(warm * 60)}`));
    for (let i = 0; i < n; i++) {
      entries.forEach(item => {
        const ex = { ...item, ...continuousEntry(block, item) };
        const zone = zoneOf(ex.cardioIntensityType, ex.cardioIntensityValue) || 2;
        out.push(segment(entrySeconds(ex.doseUnit, ex.doseValue, 600), zone,
          [ex.exerciseName, entryDoseText(ex), entryIntensityText(ex)].filter(Boolean).join(' · ')));
      });
    }
    const cool = normalizeContinuous(block.continuous).cooldownMin;
    if (cool) out.push(segment(cool * 60, 1, `Vuelta a la calma · ${formatDuration(cool * 60)}`));
    return out;
  }

  // El Mixto no lleva franja: cada estación es una fila de texto (ver stationKind/stationText).
  return out;
}

/* Tipo de bloque → cómo se dibuja (ids de blockTypes.js). */
const LAYOUT_BY_TYPE = { cardio_continuous: 'continuous', intervals: 'intervals', mixed: 'mixed' };
export function blockLayoutOf(typeId) {
  return LAYOUT_BY_TYPE[typeId] || null;
}
