import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { InfoWindow } from '../tracking/InfoCards';
import { sectionById, latestAssessment, assessmentDateLabel, fieldValue, ageFrom, GENDER_LABEL } from '../../utils/assessments';
import './assessment.css';

/* Pestaña Valoración (fase 15): un resumen de 4 tarjetas que cabe en la
   pantalla. Arriba, los datos personales y de deporte; debajo, los tres textos
   de "Notas". Lo demás se consulta en el PDF y se edita en el formulario. */

const LINE = 19; // px, igual que en assessment.css
const NOTES = [
  { key: 'biomechanical', color: 'var(--orange)' },
  { key: 'shortTerm', color: 'var(--green)' },
  { key: 'correctives', color: 'var(--accent)' },
];
const has = (v) => String(v ?? '').trim() !== '';

/* Datos personales y de deporte que existan, en el orden de la rejilla. */
function infoRows(client, assessment) {
  const label = { height: 'Altura', weight: 'Peso', occupation: 'Profesión' };
  const show = {
    birthDate: (v) => { const age = ageFrom(v); return `${assessmentDateLabel(v.slice(0, 10))}${age !== null ? ` (${age} años)` : ''}`; },
    gender: (v) => GENDER_LABEL[v] || v,
    height: (v) => (/[a-z]/i.test(v) ? v : `${v} cm`),
    weight: (v) => (/[a-z]/i.test(v) ? v : `${v} kg`),
  };
  return ['personal', 'sport'].flatMap(id => sectionById(id).fields.filter(f => f.key !== 'name').map(f => {
    const v = fieldValue(client, assessment, id, f).trim();
    return { key: f.key, label: label[f.key] || f.label, value: v && show[f.key] ? show[f.key](v) : v };
  })).filter(r => has(r.value));
}

function Card({ title, color, className = '', onEdit, onMore, children }) {
  const ref = useRef(null);
  const [clipped, setClipped] = useState(false);
  // Líneas enteras que caben (sin medias líneas) y si algo se ha cortado.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const check = () => {
      el.style.setProperty('--lines', Math.max(1, Math.floor(el.clientHeight / LINE)));
      setClipped([...el.querySelectorAll('[data-clip]')].some(x => x.scrollHeight > x.clientHeight + 1));
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);
  return (
    <section className={`vt__card ${className}`} aria-label={title}>
      <header className="vt__head">
        <span className="vt__bar" style={{ background: color }} aria-hidden="true" />
        <h3 className="vt__title">{title}</h3>
        {clipped && <button type="button" className="vl__link" onClick={onMore} aria-label={`Ver más: ${title}`}>Ver más</button>}
        <button type="button" className="vt__pencil" onClick={onEdit} aria-label={`Editar ${title}`} title="Editar"><Pencil size={13} strokeWidth={2} aria-hidden="true" /></button>
      </header>
      <div className="vt__body" ref={ref}>{children}</div>
    </section>
  );
}

/* Distancia de la rejilla al borde de arriba de la página, para que las
   tarjetas de abajo lleguen justo al final de la pantalla. Con offsetTop: la
   animación de entrada mueve la caja y engañaría a getBoundingClientRect. */
function usePageTop(ref) {
  const [top, setTop] = useState(152);
  useLayoutEffect(() => {
    const measure = () => { let y = 0; for (let e = ref.current; e; e = e.offsetParent) y += e.offsetTop; setTop(y); };
    measure();
    const ro = new ResizeObserver(measure);
    document.querySelectorAll('.cm__detail > *, .cm__detail-tabs').forEach(e => ro.observe(e));
    return () => ro.disconnect();
  }, [ref]);
  return top;
}

export default function ValoracionTab({ client, assessments, error, onRetry, onOpenForm }) {
  const ref = useRef(null);
  const top = usePageTop(ref);
  const [full, setFull] = useState(null);
  const closeFull = useCallback(() => setFull(null), []);

  const last = latestAssessment(assessments);
  const info = infoRows(client, last);
  const infoTitle = 'Información personal y deporte';
  const infoGrid = (
    <dl className="vt__info">
      {info.map(r => <div key={r.key}><dt>{r.label}</dt><dd data-clip>{r.value}</dd></div>)}
    </dl>
  );

  return (
    <div className="vt" ref={ref} style={{ '--vt-top': `${top}px` }}>
      {error && <p className="vt__state" role="alert">No se pudieron cargar las valoraciones. <button type="button" className="vl__link" onClick={onRetry}>Reintentar</button></p>}
      {!error && !assessments && <p className="vt__state" role="status">Cargando…</p>}
      {!error && assessments && (
        <>
          <Card title={infoTitle} color="var(--accent)" className="vt__card--info"
            onEdit={() => onOpenForm({ section: 'personal', field: 'phone' })} onMore={() => setFull({ title: infoTitle, body: infoGrid })}>
            {info.length > 0 && infoGrid}
          </Card>
          <div className="vt__three">
            {NOTES.map(({ key, color }) => {
              const title = sectionById('start').fields.find(f => f.key === key).label;
              const text = String(last?.sections?.start?.[key] ?? '').trim();
              return (
                <Card key={key} title={title} color={color}
                  onEdit={() => onOpenForm({ section: 'start', field: key })}
                  onMore={() => setFull({ title, body: <p className="vt__full">{text}</p> })}>
                  {text && <p className="vt__text" data-clip>{text}</p>}
                </Card>
              );
            })}
          </div>
        </>
      )}
      {full && <InfoWindow title={full.title} onClose={closeFull}>{full.body}</InfoWindow>}
    </div>
  );
}
