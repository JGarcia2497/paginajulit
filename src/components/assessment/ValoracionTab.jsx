import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Eye, Download, ChevronDown, Plus } from 'lucide-react';
import { storage } from '../../services/storage';
import { savedAssessments, latestAssessment, draftAssessment, assessmentDateLabel } from '../../utils/assessments';
import { lastTests } from '../../utils/clientSummary';
import { formatDayKey } from '../../utils/dateUtils';
import AssessmentTab from '../AssessmentTab';
import ClientMarks from '../ClientMarks';
import './assessment.css';

/* Pestaña Valoración: lo guardado en tarjetas compactas (texto tal cual, con
   sus saltos de línea), el botón "Crear valoración" y el PDF de la última.
   Debajo siguen las valoraciones antiguas (anamnesis y tests) y las Marcas. */

const GENDER = { male: 'Masculino', female: 'Femenino', other: 'Otro' };
const nf = new Intl.NumberFormat('es', { maximumFractionDigits: 2 });
const has = (v) => typeof v === 'string' ? v.trim() !== '' : v !== null && v !== undefined && v !== '';

function Card({ title, color = 'var(--accent)', onEdit, onOpenForm, children, wide = false }) {
  return (
    <section className={`vt__card ${wide ? 'vt__card--wide' : ''}`} aria-label={title}>
      <header className="vt__card-head">
        <span className="vt__bar" style={{ background: color }} aria-hidden="true" />
        <h3 className="vt__card-title">{title}</h3>
        {onEdit && onOpenForm && <button type="button" className="vt__edit" onClick={onEdit} aria-label={`Editar ${title}`}>Editar</button>}
      </header>
      {children}
    </section>
  );
}

function Field({ label, value }) {
  if (!has(value)) return null;
  return (
    <div className="vt__field">
      <span className="vt__label">{label}</span>
      <p className="vt__value">{value}</p>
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
  const sec = (id) => last?.sections?.[id] || {};

  const edit = onOpenForm ? (section) => () => onOpenForm({ section }) : () => undefined;

  const personalFields = [
    ['Fecha de nacimiento', client.birthDate ? formatDayKey(client.birthDate) : ''],
    ['Sexo', GENDER[client.gender] || ''],
    ['Teléfono', client.phone],
    ['Email', client.email],
    ['Profesión o actividad diaria', client.occupation],
    ['Observaciones', client.generalNotes],
  ].filter(([, v]) => has(v));
  const sportFields = [
    ['Nivel', client.level],
    ['Número de sesiones a la semana', client.sessionsPerWeek],
    ['Experiencia en fuerza', client.strengthExperience],
  ].filter(([, v]) => has(v));
  const injuries = [['Lesiones y molestias actuales', sec('injuries').current], ['Lesiones previas', sec('injuries').previous]].filter(([, v]) => has(v));
  const goals = sec('goals').text;
  const f = sec('functional');
  const left = [['Marcha', f.gait], ['Estática postural', f.posture]].filter(([, v]) => has(v));
  const right = [['Tests globales', f.globalTests], ['Tests analíticos', f.analyticTests]].filter(([, v]) => has(v));
  const limits = [['Limitantes biomecánicos', sec('limitations').biomechanical], ['Otros limitantes', sec('limitations').other]].filter(([, v]) => has(v));
  const start = [['Desde dónde empezamos', sec('start').origin], ['Objetivos a corto plazo', sec('start').shortTerm]].filter(([, v]) => has(v));

  const top = [
    personalFields.length > 0 && <Card onOpenForm={onOpenForm} key="p" title="Información personal" onEdit={edit('personal')}>{personalFields.map(([l, v]) => <Field key={l} label={l} value={v} />)}</Card>,
    sportFields.length > 0 && <Card onOpenForm={onOpenForm} key="s" title="Ficha deportiva" onEdit={edit('sport')}>{sportFields.map(([l, v]) => <Field key={l} label={l} value={v} />)}</Card>,
    injuries.length > 0 && <Card onOpenForm={onOpenForm} key="i" title="Historial de lesiones" color="var(--orange)" onEdit={edit('injuries')}>{injuries.map(([l, v]) => <Field key={l} label={l} value={v} />)}</Card>,
    has(goals) && <Card onOpenForm={onOpenForm} key="g" title="Objetivos" color="var(--green)" onEdit={edit('goals')}><Field label="Objetivos" value={goals} /></Card>,
    quant.length > 0 && (
      <Card onOpenForm={onOpenForm} key="q" title="Valoración cuantitativa" onEdit={edit('quant')}>
        <table className="vt__table">
          <thead><tr><th scope="col">Test</th><th scope="col">Actual</th><th scope="col">Anterior</th><th scope="col">Cambio</th></tr></thead>
          <tbody>
            {quant.map(t => (
              <tr key={t.id}>
                <th scope="row">{t.name}</th>
                <td>{nf.format(t.current)}{t.unit ? ` ${t.unit}` : ''}</td>
                <td className="vt__muted">{t.previous !== null ? nf.format(t.previous) : '—'}</td>
                <td className={t.better === 'mejora' ? 'vt__up' : t.better === 'empeora' ? 'vt__down' : 'vt__muted'}>{t.change === null ? '—' : `${t.change > 0 ? '+' : ''}${nf.format(t.change)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    ),
  ].filter(Boolean);

  const bottom = [
    limits.length > 0 && <Card onOpenForm={onOpenForm} key="l" title="Limitantes" color="var(--orange)" onEdit={edit('limitations')}>{limits.map(([l, v]) => <Field key={l} label={l} value={v} />)}</Card>,
    start.length > 0 && <Card onOpenForm={onOpenForm} key="st" title="Punto de partida" onEdit={edit('start')}>{start.map(([l, v]) => <Field key={l} label={l} value={v} />)}</Card>,
  ].filter(Boolean);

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
        <>
          {top.length > 0 && <div className="vt__grid">{top}</div>}
          {(left.length > 0 || right.length > 0) && (
            <Card onOpenForm={onOpenForm} title="Valoración funcional" onEdit={edit('functional')} wide>
              <div className="vt__two">
                <div>{left.map(([l, v]) => <Field key={l} label={l} value={v} />)}</div>
                <div>{right.map(([l, v]) => <Field key={l} label={l} value={v} />)}</div>
              </div>
            </Card>
          )}
          {bottom.length > 0 && <div className="vt__grid">{bottom}</div>}
          {top.length === 0 && bottom.length === 0 && left.length === 0 && right.length === 0 && (
            <p className="vt__state">Todavía no hay datos de valoración. Pulsa «Crear valoración» para empezar.</p>
          )}
        </>
      )}

      <section className="vt__old" aria-label="Valoraciones anteriores y marcas">
        <AssessmentTab clientId={client.id} />
        <h3 className="vt__old-title">Marcas (1RM)</h3>
        <ClientMarks clientId={client.id} />
      </section>
    </div>
  );
}
