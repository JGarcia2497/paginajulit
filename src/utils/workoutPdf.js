import { jsPDF } from 'jspdf';
import { storage } from '../services/storage';
import { formatDate } from './dateUtils';
import { extractYouTubeId } from './youtubeHelpers';
import { getBlockType, roundsText, formatIntensity } from './blockTypes';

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
const GRAY_900 = hex('#111827');
const WHITE = [255, 255, 255];
const NOTES_TEXT = hex('#92400E'); // ámbar oscuro: las notas del entrenador

const MX = 12;              // margen lateral
const TOP = 10;             // margen superior
const FOOTER_H = 14;        // reservado para el pie
const BLOCK_GAP = 4;        // separación entre bloques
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
  return hasLoad ? `${repsPart} @ ${ex.loadValue} kg` : repsPart;
}

function formatRest(ex) {
  return ex.restSeconds ? `${ex.restSeconds} s` : '—';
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
function measureRow(doc, ex, info, cols) {
  const name = ex.exerciseName || info?.name || 'Ejercicio';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.3);
  const nameW = cols.exercise - THUMB_W - 5 - (info?.videoUrl ? 4 : 0);
  const nameLines = doc.splitTextToSize(name, nameW).slice(0, 2);

  const notes = (ex.instructions || '').trim();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  const notesLines = notes ? doc.splitTextToSize(notes, cols.notes - 4) : [];

  doc.setFontSize(7.8);
  const repsLines = doc.splitTextToSize(formatReps(ex), cols.reps - 3).slice(0, 2);

  const textLines = Math.max(nameLines.length, notesLines.length, repsLines.length, 1);
  const height = Math.max(THUMB_H, textLines * LINE + 0.6) + ROW_PAD * 2;
  return { name, nameLines, notesLines, repsLines, height };
}

function measureBlock(doc, block, exercisesById, cols) {
  const rows = (block.exercises || []).map(ex => {
    const info = exercisesById.get(String(ex.exerciseId));
    return { ex, info, m: measureRow(doc, ex, info, cols) };
  });
  const rowsH = rows.reduce((n, r) => n + r.m.height, 0);
  const emptyH = rows.length === 0 ? 7 : 0;
  return { rows, height: HEAD_H + COLS_H + rowsH + emptyH + 1.5 };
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

/* Cabecera del bloque (nombre en el color de su tipo, descripción y píldora
   de vueltas/series) + fila de columnas. Devuelve la y siguiente. */
function drawBlockHead(doc, x, y, w, block, tone, cols, continued) {
  const fg = hex(tone.fg), bg = hex(tone.bg), border = hex(tone.border);
  // Fondo suave del tono: esquinas de arriba redondeadas como la tarjeta
  doc.setFillColor(...bg);
  doc.roundedRect(x, y, w, HEAD_H, 2, 2, 'F');
  doc.rect(x, y + 2, w, HEAD_H - 2, 'F');
  doc.setDrawColor(...border);
  doc.setLineWidth(0.25);
  doc.line(x, y + HEAD_H, x + w, y + HEAD_H);

  // Píldora "3 series"
  const pill = roundsText(block);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  const pillW = doc.getTextWidth(pill) + 5;
  const px = x + w - pillW - 3;
  doc.setFillColor(...WHITE);
  doc.setDrawColor(...border);
  doc.roundedRect(px, y + 1.6, pillW, 4.4, 2.2, 2.2, 'FD');
  doc.setTextColor(...fg);
  doc.text(pill, px + pillW / 2, y + 4.65, { align: 'center' });

  // Nombre + descripción en una línea
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.3);
  doc.setTextColor(...fg);
  const name = (block.name || 'Bloque') + (continued ? ' (continuación)' : '');
  const nameTxt = fitText(doc, name, w * 0.45);
  doc.text(nameTxt, x + 3, y + 5.1);
  const desc = (block.description || '').replace(/\s+/g, ' ').trim();
  if (desc && !continued) {
    const dx = x + 3 + doc.getTextWidth(nameTxt) + 3;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...GRAY_600);
    doc.text(fitText(doc, desc, px - dx - 3), dx, y + 5.05);
  }

  // Columnas
  y += HEAD_H;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.setTextColor(...GRAY_500);
  let cx = x + 1;
  [['EJERCICIO', cols.exercise], ['REPS', cols.reps], ['INTENSIDAD', cols.intensity], ['DESCANSO', cols.rest], ['NOTAS', cols.notes]]
    .forEach(([label, cw]) => { doc.text(label, cx + 2, y + 3.4); cx += cw; });
  doc.setDrawColor(...GRAY_200);
  doc.setLineWidth(0.15);
  doc.line(x + 2, y + COLS_H, x + w - 2, y + COLS_H);
  return y + COLS_H;
}

function drawRow(doc, x, y, w, { ex, info, m }, cols, isLast) {
  let cx = x + 1;
  const top = y + ROW_PAD;
  const textY = top + 2.6;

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

  // Intensidad (RPE / RIR)
  const intensity = formatIntensity(ex);
  if (intensity) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...ACCENT_TEXT);
    doc.text(intensity, cx + 2, textY);
  } else {
    doc.setTextColor(...GRAY_300);
    doc.text('—', cx + 2, textY);
  }
  cx += cols.intensity;

  // Descanso
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...GRAY_600);
  doc.text(formatRest(ex), cx + 2, textY);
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
    doc.line(x + 2, y, x + w - 2, y);
  }
  return y;
}

// Borde redondeado de la tarjeta del bloque (se dibuja al final, encima)
function drawCardBorder(doc, x, y, w, h, tone) {
  doc.setDrawColor(...hex(tone.border));
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, w, h, 2, 2, 'S');
}

/* Bloque completo. Si no cabe en lo que queda de página pero sí en una
   página nueva, empieza en la siguiente (nunca se parte un bloque que quepa
   entero). Si ni así cabe, se parte entre filas y sigue con su cabecera. */
function drawBlock(doc, y, block, exercisesById) {
  const x = MX, w = usableW(doc);
  const cols = columns(doc);
  const tone = getBlockType(block.type).tone;
  const { rows, height } = measureBlock(doc, block, exercisesById, cols);
  const bottom = pageH(doc) - FOOTER_H;
  const fresh = bottom - TOP;

  if (y + height > bottom && height <= fresh) {
    doc.addPage();
    y = TOP;
  }

  let cardTop = y;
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
      drawCardBorder(doc, x, cardTop, w, y - cardTop + 1.5, tone);
      doc.addPage();
      cardTop = TOP;
      y = drawBlockHead(doc, x, TOP, w, block, tone, cols, true);
    }
    y = drawRow(doc, x, y, w, row, cols, i === rows.length - 1);
  });

  y += 1.5;
  drawCardBorder(doc, x, cardTop, w, y - cardTop, tone);
  return y + BLOCK_GAP;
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
