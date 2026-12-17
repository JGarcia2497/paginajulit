import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FileText, Eye, Download, ChevronDown, Plus, X } from 'lucide-react';
import { storage } from '../../services/storage';
import { SECTIONS, savedAssessments, latestAssessment, draftAssessment, assessmentDateLabel, fieldValue } from '../../utils/assessments';
import { lastTests } from '../../utils/clientSummary';
import { formatDayKey } from '../../utils/dateUtils';
import { overlayCloseProps } from '../../utils/overlayClose';
import '../assign/WorkoutAssignmentModal.css';
import './assessment.css';

/* Pestaña Valoración (9e · parte 6): siempre las 8 tarjetas del formulario,
   todas del mismo tamaño. Con datos, el texto se recorta y "Ver todo" abre el
   contenido entero; sin datos, "Sin datos" y el enlace "Rellenar" abre el
   formulario en ese apartado. */

const GENDER = { male: 'Masculino', female: 'Femenino', other: 'Otro' };
const nf = new Intl.NumberFormat('es', { maximumFractionDigits: 2 });
const has = (v) => typeof v === 'string' ? v.trim() !== '' : v !== null && v !== undefined && v !== '';
const BAR = { injuries: 'var(--orange)', goals: 'var(--green)' };

function Field({ label, value }) {
  return (
    <div className="vt__field">
      <span className="vt__label">{label}</span>
      <p className="vt__value">{value}</p>
    </div>
  );
}

function QuantTable({ rows }) {
  return (
    <table className="vt__table">
      <thead><tr><th scope="col">Test</th><th scope="col">Actual</th><th scope="col">Anterior</th><th scope="col">Cambio</th></tr></thead>
      <tbody>
        {rows.map(t => (
          <tr key={t.id}>
            <th scope="row">{t.name}</th>
            <td>{nf.format(t.current)}{t.unit ? ` ${t.unit}` : ''}</td>
            <td className="vt__muted">{t.previous !== null ? nf.format(t.previous) : '—'}</td>
            <td className={t.better === 'mejora' ? 'vt__up' : t.better === 'empeora' ? 'vt__down' : 'vt__muted'}>{t.change === null ? '—' : `${t.change > 0 ? '+' : ''}${nf.format(t.change)}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Card({ section, onFill, onFull, hasData, children }) {
  const bodyRef = useRef(null);
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return undefined;
    const check = () => setOverflow(el.scrollHeight > el.clientHeight + 1
      || [...el.querySelectorAll('.vt__value')].some(v => v.scrollHeight > v.clientHeight + 1));
    check();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  });
  return (
    <section className="vt__card" aria-label={section.label}>
      <header className="vt__card-head">
        <span className="vt__bar" style={{ background: BAR[section.id] || 'var(--accent)' }} aria-hidden="true" />
        <h3 className="vt__card-title">{section.label}</h3>
        {hasData
          ? <button type="button" className="vt__edit" onClick={onFill} aria-label={`Editar ${section.label}`}>Editar</button>
          : <button type="button" className="vt__edit" onClick={onFill} aria-label={`Rellenar ${section.label}`}>Rellenar</button>}
      </header>
      {hasData ? (
        <>
          <div className="vt__body" ref={bodyRef}>{children}</div>
          {overflow && <button type="button" className="vt__more" onClick={onFull}>Ver todo</button>}
        </>
      ) : (
        <p className="vt__empty">Sin datos</p>
      )}
    </section>
  );
}

function FullModal({ section, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-label={section.label} {...overlayCloseProps(onClose)}>
      <div className="el__modal vt__modal" onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <h2 className="wa__title">{section.label}</h2>
          <button type="button" className="wa__close" aria-label="Cerrar" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="vt__modal-body">{children}</div>
      </div>
    </div>
  );
}

export default function ValoracionTab({ client, onOpenForm, onPdf, reloadKey }) {
  const [state, setState] = useState('loading');
  const [list, setList] = useState([]);
  const [tests, setTests] = useState({ results: [], defs: [] });
  const [menuOpen, setMenuOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, results, defs] = await Promise.all([
        storage.getAssessments(client.id),
        storage.getTestResults(client.id),
        storage.getTestDefinitions(),
      ]);
      setList(a);
      setTests({ results, defs });
      setState('ready');
    } catch (err) {
      console.error('Error cargando las valoraciones', err);
      setState('error');
    }
  }, [client.id]);

  useEffect(() => { load(); }, [load, reloadKey]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !e.target.closest?.('.vt__pdf')) setMenuOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [menuOpen]);

  const saved = useMemo(() => savedAssessments(list), [list]);
  const last = latestAssessment(list);
  const draft = draftAssessment(list);
  const quant = useMemo(() => lastTests(tests.defs, tests.results, 12), [tests]);
  const [full, setFull] = useState(null);
  const closeFull = useCallback(() => setFull(null), []);
  const edit = onOpenForm ? (section) => () => onOpenForm({ section }) : () => undefined;

  // Pares etiqueta/valor de cada apartado (solo los que tienen contenido).
  const fieldsOf = (section) => section.fields.map(f => {
    let v = fieldValue(client, last, section.id, f);
    if (f.kind === 'gender') v = GENDER[v] || '';
    if (f.kind === 'date' && v) v = formatDayKey(v);
    if (has(v) && f.key === 'height') v = `${v} cm`;
    if (has(v) && f.key === 'weight') v = `${v} kg`;
    return [f.label.replace(/ \(.*\)$/, ''), v];
  }).filter(([, v]) => has(v));

  const cards = SECTIONS.map(section => {
    if (section.id === 'quant') return { section, hasData: quant.length > 0, render: (all) => <QuantTable rows={all ? quant : quant.slice(0, 4)} /> };
    const rows = fieldsOf(section);
    return { section, hasData: rows.length > 0, render: () => rows.map(([l, v]) => <Field key={l} label={l} value={v} />) };
  });

  const lastLabel = last ? assessmentDateLabel(last.date) : '';

  return (
    <div className="vt">
      <div className="vt__top">
        <div className="vt__top-main">
          <h2 className="vt__title">Valoración</h2>
          <p className="vt__sub">
            {last ? `Última: ${lastLabel} · ${saved.length} valoracion${saved.length === 1 ? '' : 'es'}` : 'Todavía no hay valoraciones guardadas'}
          </p>
          <button type="button" className="vt__create" onClick={() => onOpenForm({ section: null, create: true })} disabled={!onOpenForm}>
            <Plus size={15} strokeWidth={2.25} aria-hidden="true" />
            {draft ? 'Continuar valoración' : 'Crear valoración'}
          </button>
        </div>

        {last && (
          <div className="vt__pdf">
            <FileText size={22} strokeWidth={1.75} className="vt__pdf-icon" aria-hidden="true" />
            <div className="vt__pdf-main">
              <span className="vt__pdf-name">Valoración {lastLabel}</span>
              <div className="vt__pdf-actions">
                <button type="button" className="vt__mini" onClick={() => onPdf(last, 'view')} disabled={!onPdf}><Eye size={13} strokeWidth={2} aria-hidden="true" />Ver</button>
                <button type="button" className="vt__mini" onClick={() => onPdf(last, 'download')} disabled={!onPdf}><Download size={13} strokeWidth={2} aria-hidden="true" />Descargar</button>
                {saved.length > 1 && (
                  <button type="button" className="vt__mini" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(o => !o)}>
                    Anteriores<ChevronDown size={13} strokeWidth={2} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            {menuOpen && (
              <ul className="vt__prev" role="menu">
                {saved.slice(1).map(a => (
                  <li key={a.id} className="vt__prev-row" role="none">
                    <span>Valoración {assessmentDateLabel(a.date)}</span>
                    <span className="vt__prev-actions">
                      <button type="button" className="vt__mini" onClick={() => { setMenuOpen(false); onPdf(a, 'view'); }} disabled={!onPdf}>Ver</button>
                      <button type="button" className="vt__mini" onClick={() => { setMenuOpen(false); onPdf(a, 'download'); }} disabled={!onPdf}>Descargar</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {state === 'loading' && <p className="vt__state" role="status">Cargando valoraciones…</p>}
      {state === 'error' && <p className="vt__state" role="alert">No se pudieron cargar las valoraciones. <button type="button" className="vt__mini" onClick={load}>Reintentar</button></p>}

      {state === 'ready' && (
        <div className="vt__grid">
          {cards.map(c => (
            <Card key={c.section.id} section={c.section} hasData={c.hasData} onFill={edit(c.section.id)} onFull={() => setFull(c)}>
              {c.render(false)}
            </Card>
          ))}
        </div>
      )}
      {full && <FullModal section={full.section} onClose={closeFull}>{full.render(true)}</FullModal>}
    </div>
  );
}
