import { jsPDF } from 'jspdf';
import { storage } from '../services/storage';
import { formatDate } from './dateUtils';
import { extractYouTubeId } from './youtubeHelpers';
import { getBlockType, roundsText, formatIntensity } from './blockTypes';
import {
  isCardioEntry, entryDoseText, entryIntensityText, cadenceText, formatDose, formatCardioIntensity,
  normalizeIntervals, intervalStructureLines, intervalTotalText, mixedStructureText, mixedFormatHelp, continuousStructureLines, blockZoneSegments, stationKind
} from './cardioZones';

/* PDF de una sesión: tabla compacta con miniaturas, con el mismo aspecto
   que la web. Colores calcados de src/index.css (--accent, --accent-soft,
   --accent-text, --gray-*) y de los tonos de cada tipo de bloque
   (blockTypes.js). Unidades en mm, A4 vertical. */
const hex = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const ACCENT = hex('#4F46E5');
const ACCENT_SOFT = hex('#EEF2FF');
const ACCENT_BORDER = hex('#E0E7FF');
const ACCENT_TEXT = hex('#3730A3');
const GRAY_50 = hex('#F9FAFB');
const GRAY_100 = hex('#F3F4F6');
const GRAY_200 = hex('#DEE2E6');
const GRAY_300 = hex('#D1D5DB');
const GRAY_400 = hex('#9CA3AF');
const GRAY_500 = hex('#6B7280');
const GRAY_600 = hex('#4B5563');
const GRAY_800 = hex('#1F2937');
const GRAY_900 = hex('#111827');
const WHITE = [255, 255, 255];
const NOTES_TEXT = hex('#92400E'); // ámbar oscuro: las notas del entrenador

const MX = 12;              // margen lateral
const TOP = 10;             // margen superior
const FOOTER_H = 14;        // reservado para el pie
const BLOCK_GAP = 6;        // separación entre bloques (sin contorno)
const HEAD_H = 7.5;         // cabecera de cada bloque
const COLS_H = 5;           // fila con los nombres de columna
const THUMB_W = 11.6;       // miniatura ~44×28 px
const THUMB_H = 7.4;
const ROW_PAD = 1.6;
const LINE = 3.3;           // alto de línea del texto de la tabla

function pageW(doc) { return doc.internal.pageSize.getWidth(); }
function pageH(doc) { return doc.internal.pageSize.getHeight(); }
function usableW(doc) { return pageW(doc) - MX * 2; }

// Anchos de columna: Ejercicio · Reps · Intensidad · Descanso · Notas
function columns(doc) {
  const w = usableW(doc) - 2; // 1 mm de aire a cada lado dentro de la tarjeta
  const exercise = 66, reps = 26, intensity = 20, rest = 17;
  return { exercise, reps, intensity, rest, notes: w - exercise - reps - intensity - rest };
}

function formatReps(ex) {
  const reps = (ex.plannedReps ?? '').toString().trim();
  const repsPart = /^\d+$/.test(reps) ? `${reps} reps` : (reps || '—');
  const hasLoad = ex.loadValue !== null && ex.loadValue !== undefined && ex.loadValue !== '';
  const pct = !hasLoad && ex.loadPercent ? `${String(ex.loadPercent).replace('.', ',')} % 1RM` : '';
  const sets = ex.fromCycle && Number(ex.plannedSets) > 0 ? `${ex.plannedSets} × ` : '';
  return hasLoad ? `${sets}${repsPart} @ ${ex.loadValue} kg` : (pct ? `${sets}${repsPart} @ ${pct}` : `${sets}${repsPart}`);
}

function formatRest(ex) {
  return ex.restSeconds ? `${ex.restSeconds} s` : '—';
}

/* ── Cardio (fase 8) ──
   Misma tabla; cambian los nombres de las columnas según el bloque y, en
   los de cardio, debajo de la cabecera van la estructura (intervalos,
   formato del mixto) y la franja por zonas, sin contornos. */
const STRIP_H = 11;         // franja por zonas (≈ 48 px)
const STRUCT_LINE = 3.6;

const layoutOf = (block) => getBlockType(block?.type).layout || null;

function columnLabels(layout) {
  if (layout === 'mixed') return ['ESTACIÓN', 'DOSIS', 'INTENSIDAD', 'CADENCIA', 'NOTAS'];
  if (layout) return ['EJERCICIO', 'DURACIÓN', 'INTENSIDAD', 'CADENCIA', 'NOTAS'];
  return ['EJERCICIO', 'REPS', 'INTENSIDAD', 'DESCANSO', 'NOTAS'];
}

// Texto de las columnas Reps/Dosis, Intensidad y la tercera (Descanso,
// Cadencia) de un ejercicio.
function rowCells(ex, block) {
  const layout = layoutOf(block);
  if (isCardioEntry(ex)) {
    if (layout === 'intervals') {
      const c = normalizeIntervals(block.intervals);
      const n = Number(block.rounds) || 1;
      const work = formatDose(c.workUnit, c.workValue);
      return {
        dose: work ? `${n} × ${work}` : '—',
        intensity: [formatCardioIntensity(c.workIntensityType, c.workIntensityValue), formatCardioIntensity(c.recIntensityType, c.recIntensityValue)].filter(Boolean).join(' / '),
        third: cadenceText(ex) || '—',
      };
    }
    return {
      dose: entryDoseText(ex) || '—',
      intensity: entryIntensityText(ex),
      third: cadenceText(ex) || '—',
    };
  }
  return {
    dose: formatReps(ex),
    intensity: formatIntensity(ex),
    third: layout ? '—' : formatRest(ex),
  };
}

function structureLines(block) {
  const layout = layoutOf(block);
  if (layout === 'intervals') {
    // La fuente del PDF no tiene "≈": se escribe "aprox.".
    const total = intervalTotalText(block).replace('≈', 'aprox.');
    return [intervalStructureLines(block).join(' · ') + (total ? ` · Total ${total}` : '')];
  }
  if (layout === 'mixed') return [mixedStructureText(block)].filter(Boolean);
  if (layout === 'continuous') {
    const l = continuousStructureLines(block).join(' · ').replace('≈', 'aprox.');
    return l ? [l] : [];
  }
  return [];
}

// Explicación escrita del formato (solo bloques mixtos); en el PDF no hay desplegables.
function helpLines(doc, block, w) {
  if (layoutOf(block) !== 'mixed') return [];
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.4);
  return doc.splitTextToSize(mixedFormatHelp(block), w - 4);
}

function structureHeight(doc, block, w) {
  if (!layoutOf(block)) return 0;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  const lines = structureLines(block).flatMap(l => doc.splitTextToSize(l, w - 4));
  const help = helpLines(doc, block, w);
  const segs = blockZoneSegments(block);
  return (lines.length ? lines.length * STRUCT_LINE + 1.5 : 0) + (help.length ? help.length * 3.3 + 1.5 : 0) + (segs.length ? STRIP_H + 2.5 : 0);
}

/* Estructura y franja por zonas: barras rellenas del color de su zona,
   ancho según su tiempo y alto según la zona, sobre una línea gris. */
function drawStructure(doc, x, y, w, block) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...GRAY_600);
  const lines = structureLines(block).flatMap(l => doc.splitTextToSize(l, w - 4));
  let cy = y + 1;
  lines.forEach(line => { cy += STRUCT_LINE; doc.text(line, x + 2, cy - 0.6); });
  if (lines.length) cy += 1.5;

  const help = helpLines(doc, block, w);
  if (help.length) {
    doc.setTextColor(...GRAY_500);
    help.forEach(line => { cy += 3.3; doc.text(line, x + 2, cy - 0.6); });
    cy += 1.5;
  }

  const segs = blockZoneSegments(block);
  if (segs.length) {
    const gap = 0.4;
    const innerW = w - 4 - gap * (segs.length - 1);
    const total = segs.reduce((n, sg) => n + sg.seconds, 0) || 1;
    const minW = 0.6;
    const extra = segs.reduce((n, sg) => n + Math.max(0, minW - innerW * sg.seconds / total), 0);
    const scale = Math.max(0.1, (innerW - extra) / innerW);
    const bottom = cy + STRIP_H;
    let bx = x + 2;
    segs.forEach(sg => {
      const bw = Math.max(minW, innerW * sg.seconds / total * scale);
      const bh = STRIP_H * sg.height;
      doc.setFillColor(...hex(sg.color));
      doc.rect(bx, bottom - bh, bw, bh, 'F');
      bx += bw + gap;
    });
    doc.setDrawColor(...GRAY_200);
    doc.setLineWidth(0.2);
    doc.line(x + 2, bottom, x + w - 2, bottom);
    cy = bottom + 2.5;
  }
  return cy;
}

// Texto recortado con "…" para que quepa en una línea de `maxW` mm.
function fitText(doc, text, maxW) {
  const str = String(text || '');
  if (doc.getTextWidth(str) <= maxW) return str;
  let lo = 0, hi = str.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (doc.getTextWidth(str.slice(0, mid).trimEnd() + '…') <= maxW) lo = mid; else hi = mid - 1;
  }
  return str.slice(0, lo).trimEnd() + '…';
}

/* ── Cabecera: tarjeta azul suave con logo, título, descripción y a la
   derecha Deportista · Fecha · Duración ── */
function drawHeader(doc, snap, { clientName, scheduledAt }) {
  const x = MX, y = TOP, w = usableW(doc);
  const rightW = 56;
  const leftW = w - rightW - 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  const titleLines = doc.splitTextToSize(snap.name || 'Entrenamiento', leftW).slice(0, 2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const desc = (snap.description || '').trim();
  const descLines = desc ? doc.splitTextToSize(desc, leftW).slice(0, 3) : [];

  const leftH = 9 + titleLines.length * 6 + (descLines.length ? descLines.length * 3.6 + 1 : 0) + 3;
  const h = Math.max(leftH, 26);

  doc.setFillColor(...ACCENT_SOFT);
  doc.setDrawColor(...ACCENT_BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(x, y, w, h, 3, 3, 'FD');

  // Logo
  doc.setFillColor(...ACCENT);
  doc.roundedRect(x + 5, y + 4, 5.5, 5.5, 1.4, 1.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...WHITE);
  doc.text('J', x + 7.75, y + 7.7, { align: 'center' });
  doc.setFontSize(9);
  doc.setTextColor(...ACCENT);
  doc.text('Julit', x + 12.5, y + 7.9);

  // Título y descripción
  let ty = y + 15.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...ACCENT_TEXT);
  titleLines.forEach((line, i) => doc.text(line, x + 5, ty + i * 6));
  ty += (titleLines.length - 1) * 6 + 5;
  if (descLines.length) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...GRAY_600);
    descLines.forEach((line, i) => doc.text(line, x + 5, ty + i * 3.6));
  }

  // Datos a la derecha
  const items = [
    ['Deportista', clientName || '—'],
    ['Fecha', scheduledAt ? formatDate(scheduledAt) : '—'],
    ['Duración', `${snap.estimatedDurationMinutes || 60} min`],
  ];
  const rx = x + w - 5;
  const lx = x + w - rightW;
  doc.setDrawColor(...ACCENT_BORDER);
  doc.line(lx - 3, y + 4, lx - 3, y + h - 4);
  const rowH = 6;
  let ry = y + (h - items.length * rowH) / 2 + 4;
  items.forEach(([label, value]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(...GRAY_500);
    doc.text(label.toUpperCase(), lx, ry);
    doc.setFontSize(8.5);
    doc.setTextColor(...GRAY_900);
    doc.text(fitText(doc, value, rightW - 22), rx, ry, { align: 'right' });
    ry += rowH;
  });

  return y + h + 5;
}

/* ── Medidas de un ejercicio (para saber la altura de cada fila) ── */
function measureRow(doc, ex, info, cols, block, index) {
  const cells = rowCells(ex, block);
  const baseName = ex.exerciseName || info?.name || 'Ejercicio';
  const name = layoutOf(block) === 'mixed' ? `${index + 1}. ${baseName}` : baseName;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.3);
  const nameW = cols.exercise - THUMB_W - 5 - (info?.videoUrl ? 4 : 0);
  const nameLines = doc.splitTextToSize(name, nameW).slice(0, 2);

  const notes = (ex.instructions || '').trim();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const notesLines = notes ? doc.splitTextToSize(notes, cols.notes - 4) : [];

  doc.setFontSize(7.8);
  const repsLines = doc.splitTextToSize(cells.dose, cols.reps - 3).slice(0, 2);
  doc.setFont('helvetica', 'bold');
  const intensityLines = cells.intensity ? doc.splitTextToSize(cells.intensity, cols.intensity - 3).slice(0, 2) : [];

  const textLines = Math.max(nameLines.length, notesLines.length, repsLines.length, intensityLines.length, 1);
  const height = Math.max(THUMB_H, textLines * LINE + 0.6) + ROW_PAD * 2;
  const bar = layoutOf(block) === 'mixed' ? stationKind(ex).color : null;
  return { name, nameLines, notesLines, repsLines, intensityLines, third: cells.third, bar, height };
}

function measureBlock(doc, block, exercisesById, cols) {
  const rows = (block.exercises || []).map((ex, i) => {
    const info = exercisesById.get(String(ex.exerciseId));
    return { ex, info, m: measureRow(doc, ex, info, cols, block, i) };
  });
  const rowsH = rows.reduce((n, r) => n + r.m.height, 0);
  const emptyH = rows.length === 0 ? 7 : 0;
  const structH = structureHeight(doc, block, usableW(doc));
  return { rows, structH, height: HEAD_H + structH + COLS_H + rowsH + emptyH + 1.5 };
}

function drawImage(doc, x, y, imageData) {
  doc.setFillColor(...GRAY_100);
  doc.roundedRect(x, y, THUMB_W, THUMB_H, 0.8, 0.8, 'F');
  if (!imageData) return;
  try {
    const props = doc.getImageProperties(imageData);
    const scale = Math.min(THUMB_W / props.width, THUMB_H / props.height);
    const iw = props.width * scale;
    const ih = props.height * scale;
    doc.addImage(imageData, props.fileType || 'JPEG', x + (THUMB_W - iw) / 2, y + (THUMB_H - ih) / 2, iw, ih);
  } catch (err) {
    console.warn('No se pudo dibujar la imagen del ejercicio en el PDF:', err);
  }
}

// Botón ▶ (círculo índigo con triángulo blanco), enlazado al vídeo
function drawPlay(doc, cx, cy, url) {
  doc.setFillColor(...ACCENT);
  doc.circle(cx, cy, 1.5, 'F');
  doc.setFillColor(...WHITE);
  doc.triangle(cx - 0.55, cy - 0.85, cx - 0.55, cy + 0.85, cx + 0.85, cy, 'F');
  doc.link(cx - 1.8, cy - 1.8, 3.6, 3.6, { url });
}

/* Cabecera del bloque, discreta: barrita vertical del color del tipo,
   nombre en gris oscuro, "· 3 series" en gris y la descripción a la derecha
   en gris claro; debajo una línea gris fina. Luego, la fila de columnas.
   Devuelve la y siguiente. */
function drawBlockHead(doc, x, y, w, block, tone, cols, continued) {
  // Barrita de 4×18 px (≈1,1×4,8 mm)
  doc.setFillColor(...hex(tone.bar || tone.fg));
  doc.roundedRect(x + 1, y + 1.35, 1.1, 4.8, 0.5, 0.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.3);
  doc.setTextColor(...GRAY_800);
  const name = (block.name || 'Bloque') + (continued ? ' (continuación)' : '');
  const nameTxt = fitText(doc, name, w * 0.4);
  const nx = x + 4;
  doc.text(nameTxt, nx, y + 5.1);
  let cx = nx + doc.getTextWidth(nameTxt);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.setTextColor(...GRAY_500);
  const rounds = ` · ${roundsText(block)}`;
  doc.text(rounds, cx, y + 5.1);
  cx += doc.getTextWidth(rounds);

  const desc = (block.description || '').replace(/\s+/g, ' ').trim();
  if (desc && !continued) {
    doc.setFontSize(7.8);
    doc.setTextColor(...GRAY_400);
    doc.text(fitText(doc, desc, x + w - cx - 6), x + w - 1, y + 5.05, { align: 'right' });
  }

  doc.setDrawColor(...GRAY_200);
  doc.setLineWidth(0.2);
  doc.line(x, y + HEAD_H, x + w, y + HEAD_H);

  y += HEAD_H;

  // Columnas
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.setTextColor(...GRAY_500);
  cx = x - 1;
  const labels = columnLabels(layoutOf(block));
  [cols.exercise, cols.reps, cols.intensity, cols.rest, cols.notes]
    .forEach((cw, i) => { doc.text(labels[i], cx + 2, y + 3.4); cx += cw; });
  doc.setDrawColor(...GRAY_200);
  doc.setLineWidth(0.15);
  doc.line(x, y + COLS_H, x + w, y + COLS_H);
  return y + COLS_H;
}

function drawRow(doc, x, y, w, { info, m }, cols, isLast) {
  let cx = x - 1;
  const top = y + ROW_PAD;
  const textY = top + 2.6;

  // Estación del mixto: barrita pequeña del color Cardio/Fuerza, a la izquierda
  if (m.bar) {
    doc.setFillColor(...hex(m.bar));
    doc.rect(cx + 0.9, top + 1, 0.9, 4.5, 'F');
  }

  // Ejercicio: miniatura, nombre (enlazado al vídeo) y ▶
  drawImage(doc, cx + 2, top, info?.imageData);
  const nx = cx + 2 + THUMB_W + 2.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.3);
  doc.setTextColor(...GRAY_900);
  m.nameLines.forEach((line, i) => doc.text(line, nx, textY + i * LINE));
  if (info?.videoUrl) {
    const lastW = doc.getTextWidth(m.nameLines[m.nameLines.length - 1] || '');
    const longest = Math.max(...m.nameLines.map(l => doc.getTextWidth(l)));
    doc.link(nx, top, longest, m.nameLines.length * LINE + 1, { url: info.videoUrl });
    drawPlay(doc, nx + lastW + 2.6, textY + (m.nameLines.length - 1) * LINE - 1.1, info.videoUrl);
  }
  cx += cols.exercise;

  // Reps (con la carga)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...GRAY_900);
  m.repsLines.forEach((line, i) => doc.text(line, cx + 2, textY + i * LINE));
  cx += cols.reps;

  // Intensidad (RPE / RIR, o zona, % FC máx, ritmo, vatios en cardio)
  if (m.intensityLines.length) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...ACCENT_TEXT);
    m.intensityLines.forEach((line, i) => doc.text(line, cx + 2, textY + i * LINE));
  } else {
    doc.setTextColor(...GRAY_300);
    doc.text('—', cx + 2, textY);
  }
  cx += cols.intensity;

  // Descanso (o cadencia en cardio)
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...GRAY_600);
  doc.text(fitText(doc, m.third, cols.rest - 3), cx + 2, textY);
  cx += cols.rest;

  // Notas (ámbar oscuro) o "—"
  doc.setFontSize(7.6);
  if (m.notesLines.length) {
    doc.setTextColor(...NOTES_TEXT);
    m.notesLines.forEach((line, i) => doc.text(line, cx + 2, textY + i * LINE));
  } else {
    doc.setTextColor(...GRAY_300);
    doc.text('—', cx + 2, textY);
  }

  y += m.height;
  if (!isLast) {
    doc.setDrawColor(...GRAY_100);
    doc.setLineWidth(0.15);
    doc.line(x, y, x + w, y);
  }
  return y;
}

/* Bloque completo. Si no cabe en lo que queda de página pero sí en una
   página nueva, empieza en la siguiente (nunca se parte un bloque que quepa
   entero). Si ni así cabe, se parte entre filas y sigue con su cabecera. */
function drawBlock(doc, y, block, exercisesById) {
  const x = MX, w = usableW(doc);
  const cols = columns(doc);
  const tone = getBlockType(block.type).tone;
  const { rows, structH, height } = measureBlock(doc, block, exercisesById, cols);
  const bottom = pageH(doc) - FOOTER_H;
  const fresh = bottom - TOP;

  if (y + height > bottom && height <= fresh) {
    doc.addPage();
    y = TOP;
  }

  y = drawBlockHead(doc, x, y, w, block, tone, cols, false);

  if (rows.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.6);
    doc.setTextColor(...GRAY_400);
    doc.text('Sin ejercicios', x + 3, y + 4.5);
    y += 7;
  }

  rows.forEach((row, i) => {
    if (y + row.m.height + 1.5 > bottom) {
      doc.addPage();
      y = drawBlockHead(doc, x, TOP, w, block, tone, cols, true);
    }
    y = drawRow(doc, x, y, w, row, cols, i === rows.length - 1);
  });

  // Bloques de cardio: después de los ejercicios, la estructura (series o
  // formato), su explicación y la franja por zonas.
  if (structH > 0) {
    if (y + structH > bottom) { doc.addPage(); y = TOP; }
    y = drawStructure(doc, x, y + 1, w, block);
  }

  // Sin contorno: los bloques se separan por espacio
  return y + 1.5 + BLOCK_GAP;
}

/* Pie de página: entrenador · fecha de generación · número de página */
function drawFooters(doc, coachName) {
  const n = doc.getNumberOfPages();
  const generated = `Generado el ${formatDate(new Date())}`;
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    const fy = pageH(doc) - 7;
    doc.setDrawColor(...GRAY_200);
    doc.setLineWidth(0.2);
    doc.line(MX, fy - 4, pageW(doc) - MX, fy - 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...GRAY_500);
    doc.text(coachName ? `Entrenador: ${coachName}` : 'Julit', MX, fy);
    doc.text(generated, pageW(doc) / 2, fy, { align: 'center' });
    doc.text(`Página ${i} de ${n}`, pageW(doc) - MX, fy, { align: 'right' });
  }
}

function slugify(name) {
  return (name || 'entrenamiento')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

/**
 * Construye el documento PDF en memoria (sin tocar red ni disco) a partir
 * del plannedSnapshot de una asignación (o de una plantilla) ya resuelto con
 * el catálogo de ejercicios. Separado de las funciones de descarga para
 * poder probar el dibujado con datos de ejemplo.
 */
export function buildWorkoutPdfDoc(snap, { clientName, coachName, scheduledAt } = {}, exercisesById = new Map()) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = drawHeader(doc, snap, { clientName, scheduledAt });
  (snap.blocks || []).forEach(block => {
    y = drawBlock(doc, y, block, exercisesById);
  });
  drawFooters(doc, coachName);
  return doc;
}

// El snapshot de una asignación solo guarda exerciseId + nombre; una
// plantilla sin asignar ni siquiera guarda el nombre junto al bloque.
// Nombre, vídeo e imagen se resuelven siempre contra el catálogo actual (si
// el ejercicio se borró o cambió después, el PDF usa lo que haya hoy).
async function resolveExerciseCatalog(snap) {
  const exercisesById = new Map();
  try {
    const exs = await storage.getExercises();
    exs.forEach(e => exercisesById.set(String(e.id), {
      name: e.name || null,
      videoUrl: e.videoUrl || null,
      imageData: e.image && e.image.startsWith('data:image/') ? e.image : null
    }));
  } catch (err) {
    console.error('No se pudo cargar el catálogo de ejercicios para el PDF:', err);
  }

  // Los ejercicios del entrenamiento sin foto propia usan la miniatura de su
  // vídeo de YouTube. Hay que descargarla para poder meterla en el PDF; si
  // falla (sin conexión, vídeo borrado...) se deja el hueco vacío.
  const usedIds = new Set((snap.blocks || []).flatMap(b => (b.exercises || []).map(ex => String(ex.exerciseId))));
  await Promise.all([...usedIds].map(async id => {
    const info = exercisesById.get(id);
    if (!info || info.imageData) return;
    const videoId = extractYouTubeId(info.videoUrl);
    if (!videoId) return;
    info.imageData = await fetchImageAsDataUrl(`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`);
  }));

  return exercisesById;
}

async function fetchImageAsDataUrl(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Genera y descarga el PDF de un entrenamiento asignado (el plan, sin
 * resultados) a partir de su plannedSnapshot.
 */
export async function downloadWorkoutAssignmentPdf(assignment, { clientName, coachName } = {}) {
  const snap = assignment?.plannedSnapshot;
  if (!snap) {
    throw new Error('Este entrenamiento todavía no tiene datos guardados para generar el PDF.');
  }

  const exercisesById = await resolveExerciseCatalog(snap);
  const doc = buildWorkoutPdfDoc(snap, { clientName, coachName, scheduledAt: assignment.scheduledAt }, exercisesById);

  const fileName = `entrenamiento-${slugify(snap.name)}${assignment.scheduledAt ? '-' + assignment.scheduledAt : ''}.pdf`;
  doc.save(fileName);
}

/**
 * Genera y descarga el PDF de una plantilla de entrenamiento suelta, sin
 * asignar a nadie todavía: deportista y fecha programada quedan en blanco
 * en vez de bloquear la descarga.
 */
export async function downloadWorkoutTemplatePdf(workout, { coachName } = {}) {
  if (!workout) {
    throw new Error('No se ha podido cargar este entrenamiento.');
  }

  const exercisesById = await resolveExerciseCatalog(workout);
  const doc = buildWorkoutPdfDoc(workout, { coachName }, exercisesById);

  doc.save(`entrenamiento-${slugify(workout.name)}.pdf`);
}
