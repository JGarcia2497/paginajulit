import { jsPDF } from 'jspdf';
import { PARTS, sectionById, assessmentDateLabel, normalizeAssessment, ageFrom, GENDER_LABEL } from './assessments';

/* PDF de una valoración (fase 9d · parte 5). Se genera en el navegador a
   partir de lo guardado en Firestore, siempre igual para esa valoración.
   Mismo estilo que workoutPdf.js: A4 vertical, mm, colores de index.css.
   Sigue las 4 partes del formulario (PARTS): título de la parte con su
   barrita y, si junta varios apartados, el nombre de cada uno. Lo vacío no
   sale y ningún título queda solo al final de una página. */
const hex = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const ACCENT = hex('#4F46E5');
const ACCENT_SOFT = hex('#EEF2FF');
const ACCENT_TEXT = hex('#3730A3');
const GRAY_200 = hex('#DEE2E6');
const GRAY_500 = hex('#6B7280');
const GRAY_700 = hex('#374151');
const GRAY_900 = hex('#111827');
const ORANGE = hex('#F97316');
const GREEN = hex('#10B981');

const MX = 12;
const TOP = 12;
const FOOTER_H = 14;
const BODY = 9.5;        // pt del texto
const LABEL = 7.8;       // pt de la etiqueta
const LINE = 4.2;        // mm por línea de texto
const LABEL_H = 3.6;
const FIELD_GAP = 3;
const SECTION_GAP = 5;
const TITLE_H = 7;
const SUBTITLE_H = 6;

const BAR_COLOR = { history: ORANGE, notes: GREEN };

const pageW = (doc) => doc.internal.pageSize.getWidth();
const pageH = (doc) => doc.internal.pageSize.getHeight();
const usableW = (doc) => pageW(doc) - MX * 2;
const has = (v) => typeof v === 'string' ? v.trim() !== '' : v !== null && v !== undefined && v !== '';

function slugName(name) {
  return (name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]+/g, '').trim().replace(/\s+/g, ' ');
}

export function assessmentPdfFileName(client, assessment) {
  const name = slugName([client?.firstName, client?.lastName].filter(Boolean).join(' '));
  return `Valoracion ${name ? name + ' ' : ''}${assessment?.date || ''}.pdf`.replace(/ \.pdf$/, '.pdf');
}

function displayValue(field, raw) {
  if (field.kind === 'gender') return GENDER_LABEL[raw] || raw;
  if (field.kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return assessmentDateLabel(raw);
  return raw;
}

function setFont(doc, style, size, color) {
  doc.setFont('helvetica', style);
  doc.setFontSize(size);
  doc.setTextColor(...color);
}

/** Construye el documento en memoria (sin red ni disco). */
export function buildAssessmentPdfDoc(rawAssessment, { client = {}, coachName = '' } = {}) {
  const assessment = normalizeAssessment(rawAssessment);
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const W = usableW(doc);
  const bottom = () => pageH(doc) - FOOTER_H;
  let y = TOP;
  const ensure = (h) => { if (y + h > bottom()) { doc.addPage(); y = TOP; } };

  const sections = assessment.sections || {};
  const get = (id, key) => sections[id]?.[key] ?? '';
  const fullName = [client.firstName, client.lastName].filter(Boolean).join(' ') || 'Deportista';

  /* ── Cabecera ── */
  const headH = 24;
  doc.setFillColor(...ACCENT_SOFT);
  doc.roundedRect(MX, y, W, headH, 2, 2, 'F');
  doc.setFillColor(...ACCENT);
  doc.rect(MX, y + 3, 1.2, headH - 6, 'F');
  setFont(doc, 'bold', 8, ACCENT_TEXT);
  doc.text('VALORACIÓN', MX + 5, y + 6.2);
  setFont(doc, 'bold', 15, GRAY_900);
  doc.text(fullName, MX + 5, y + 13);
  const age = ageFrom(get('personal', 'birthDate') || client.birthDate);
  const basics = [
    age !== null ? `${age} años` : '',
    client.height ? `${client.height} cm` : '',
    client.weight ? `${client.weight} kg` : '',
    get('sport', 'sport') || client.sport,
    get('sport', 'position') || client.position,
  ].filter(has).join(' · ');
  setFont(doc, 'normal', 9, GRAY_700);
  if (basics) {
    // Sin pisar el nombre del entrenador, que va en la misma línea.
    const room = W - 12 - (coachName ? doc.getTextWidth(`Entrenador: ${coachName}`) : 0);
    const [first, ...rest] = doc.splitTextToSize(basics, room);
    doc.text(rest.length ? `${first}...` : first, MX + 5, y + 18.5);
  }
  setFont(doc, 'normal', 8.5, GRAY_700);
  doc.text(`Fecha: ${assessmentDateLabel(assessment.date) || '—'}`, MX + W - 4, y + 13, { align: 'right' });
  if (coachName) doc.text(`Entrenador: ${coachName}`, MX + W - 4, y + 18.5, { align: 'right' });
  y += headH + SECTION_GAP;

  const drawTitle = (title, color) => {
    doc.setFillColor(...color);
    doc.rect(MX, y + 0.8, 1, 4.6, 'F');
    setFont(doc, 'bold', 11, GRAY_900);
    doc.text(title, MX + 3.2, y + 4.8);
    doc.setDrawColor(...GRAY_200);
    doc.setLineWidth(0.2);
    doc.line(MX, y + TITLE_H - 0.6, MX + W, y + TITLE_H - 0.6);
    y += TITLE_H + 1;
  };

  const drawSubtitle = (title) => {
    setFont(doc, 'bold', 9.5, ACCENT_TEXT);
    doc.text(title, MX + 3.2, y + 3.6);
    y += SUBTITLE_H;
  };

  // El principio de un apartado que no se separa de su título: etiqueta y dos
  // líneas del primer campo, o la cabecera y la primera fila de la tabla.
  const NEED_FIELD = LABEL_H + LINE * 2;
  const NEED_TABLE = 12;

  const fieldLines = (value, width) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(BODY);
    return String(value).split(/\r?\n/).flatMap(par => (par.trim() === '' ? [''] : doc.splitTextToSize(par, width)));
  };

  const drawField = (label, value) => {
    const lines = fieldLines(value, W - 3);
    ensure(LABEL_H + LINE * Math.min(2, lines.length));
    setFont(doc, 'normal', LABEL, GRAY_500);
    doc.text(label, MX + 3.2, y + 2.6);
    y += LABEL_H;
    setFont(doc, 'normal', BODY, GRAY_900);
    lines.forEach(ln => {
      if (y + LINE > bottom()) { doc.addPage(); y = TOP; }
      doc.text(ln, MX + 3.2, y + 3);
      y += LINE;
    });
    y += FIELD_GAP;
  };

  /* ── Tests cuantitativos (tabla) ── */
  const rows = (assessment.quant || []).filter(q => has(String(q.value ?? '')));
  const drawQuant = () => {
    const rowH = 6.4;
    const colX = [MX + 3.2, MX + W * 0.62, MX + W * 0.84];
    const head = () => {
      doc.setFillColor(...ACCENT_SOFT);
      doc.rect(MX, y, W, 5.6, 'F');
      setFont(doc, 'bold', 7.5, ACCENT_TEXT);
      doc.text('TEST', colX[0], y + 3.9);
      doc.text('VALOR', colX[1], y + 3.9);
      doc.text('FECHA', colX[2], y + 3.9);
      y += 5.6;
    };
    head();
    rows.forEach(q => {
      if (y + rowH > bottom()) { doc.addPage(); y = TOP; head(); }
      setFont(doc, 'normal', BODY, GRAY_900);
      const nameLines = doc.splitTextToSize(String(q.name || ''), colX[1] - colX[0] - 3);
      doc.text(nameLines[0] || '', colX[0], y + 4.4);
      doc.text(`${q.value}${q.unit ? ' ' + q.unit : ''}`, colX[1], y + 4.4);
      setFont(doc, 'normal', BODY, GRAY_700);
      doc.text(q.date ? assessmentDateLabel(q.date) : '—', colX[2], y + 4.4);
      doc.setDrawColor(...GRAY_200);
      doc.setLineWidth(0.15);
      doc.line(MX, y + rowH, MX + W, y + rowH);
      y += rowH;
    });
    y += FIELD_GAP;
  };

  /* ── Las 4 partes ── */
  // El nombre no se repite: ya está en la cabecera.
  const filledFields = (id) => sectionById(id).fields
    .filter(f => !(id === 'personal' && f.key === 'name') && has(get(id, f.key)))
    .map(f => [f.label, displayValue(f, String(get(id, f.key)))]);

  PARTS.forEach(part => {
    const blocks = part.sections
      .map(id => ({ id, fields: filledFields(id) }))
      .filter(b => (b.id === 'quant' ? rows.length > 0 : b.fields.length > 0));
    blocks.forEach((b, i) => {
      const label = sectionById(b.id).label;
      const subtitle = part.sections.length > 1 && label !== part.label;
      ensure((i === 0 ? TITLE_H + 1 : 0) + (subtitle ? SUBTITLE_H : 0) + (b.id === 'quant' ? NEED_TABLE : NEED_FIELD));
      if (i === 0) drawTitle(part.label, BAR_COLOR[part.id] || ACCENT);
      if (subtitle) drawSubtitle(label);
      if (b.id === 'quant') drawQuant();
      else b.fields.forEach(([l, v]) => drawField(l, v));
    });
    if (blocks.length) y += SECTION_GAP - FIELD_GAP;
  });

  /* ── Pie: entrenador · generado · 1/4 ── */
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    const fy = pageH(doc) - 7;
    doc.setDrawColor(...GRAY_200);
    doc.setLineWidth(0.2);
    doc.line(MX, fy - 4, pageW(doc) - MX, fy - 4);
    setFont(doc, 'normal', 7.3, GRAY_500);
    doc.text(coachName ? `Entrenador: ${coachName}` : 'Julit', MX, fy);
    doc.text(`Valoración · ${fullName}`, pageW(doc) / 2, fy, { align: 'center' });
    doc.text(`${i}/${n}`, pageW(doc) - MX, fy, { align: 'right' });
  }
  return doc;
}

/** Descarga: "Valoracion Nombre Apellido 2026-12-16.pdf". */
export function downloadAssessmentPdf(assessment, opts) {
  buildAssessmentPdfDoc(assessment, opts).save(assessmentPdfFileName(opts?.client, assessment));
}

/** Para la vista previa: un blob y su nombre de archivo. */
export function assessmentPdfBlob(assessment, opts) {
  return { blob: buildAssessmentPdfDoc(assessment, opts).output('blob'), fileName: assessmentPdfFileName(opts?.client, assessment) };
}
