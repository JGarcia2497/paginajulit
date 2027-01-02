import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { storage } from '../../services/storage';
import FilterSelect from '../ui/FilterSelect';
import { toast } from '../../utils/toast';
import {
  PARTS, GENDER_LABEL, sectionById, partIndexOf, partHasContent, newAssessmentFrom, clientPatch,
  latestAssessment, draftAssessment, todayKey, parseQuantValue, assessmentForEdit, quantForNew,
} from '../../utils/assessments';
import './assessment.css';
import { useBackClose } from '../../hooks/useBackClose';

/* Formulario "Crear valoración" (fase 15): 4 partes que caben en la pantalla.
   Las casillas de texto se reparten el alto que queda y tienen scroll dentro.
   Se guarda solo como borrador mientras se escribe; "Guardar y generar PDF" la
   marca como guardada. */

const AUTOSAVE_MS = 1200;
const GENDERS = Object.entries(GENDER_LABEL).map(([value, label]) => ({ value, label }));
const fieldId = (sectionId, key) => `af-${sectionId}-${key}`;
const written = (v) => String(v ?? '').trim() !== '';

/* Colocación de cada parte. En `columns`, cada columna es un apartado y cada
   fila, un campo o una pareja; el orden es también el del tabulador. */
const COLUMNS = {
  info: [
    { section: 'personal', rows: [['name'], ['phone', 'email'], ['birthDate', 'gender'], ['height', 'weight'], ['occupation']] },
    { section: 'sport', rows: [['sport'], ['position', 'level'], ['sessionsPerWeek'], ['strengthExperience']] },
  ],
  history: [
    { section: 'injuries', rows: [['previous'], ['current']] },
    { section: 'goals', rows: [['text']] },
    { section: 'availability', rows: [['days'], ['equipment'], ['sessionTime']] },
  ],
};

function Field({ sectionId, fieldKey, value, onChange }) {
  const field = sectionById(sectionId).fields.find(f => f.key === fieldKey);
  const id = fieldId(sectionId, fieldKey);
  const v = value ?? '';
  let input;
  if (field.kind === 'gender') {
    input = <FilterSelect id={id} size="sm" className="fsel--field af__select" value={v || null} onChange={x => onChange(x || '')} options={GENDERS} placeholder="Sin indicar" ariaLabel={field.label} />;
  } else if (field.kind) {
    input = <input id={id} type={field.kind === 'date' ? 'date' : 'text'} className="af__input" value={v} readOnly={field.kind === 'readonly'} onChange={e => onChange(e.target.value)} />;
  } else {
    input = <textarea id={id} className="af__input af__textarea" value={v} onChange={e => onChange(e.target.value)} />;
  }
  return (
    <div className={`af__field ${field.kind ? '' : 'af__field--grow'}`}>
      <label className="af__label" htmlFor={id}>{field.label}</label>
      {input}
    </div>
  );
}

/* Tests del catálogo con valor, unidad y fecha. La lista tiene su scroll. */
function QuantBox({ quant, options, onAdd, onChange, onRemove }) {
  return (
    <div className="af__field af__field--grow" role="group" aria-label="Tests cuantitativos">
      <div className="af__quant-head">
        <span className="af__label">Tests cuantitativos</span>
        <FilterSelect value={null} onChange={onAdd} options={options} size="sm" clearable={false} className="af__quant-add"
          placeholder="+ Añadir test" searchPlaceholder="Buscar test…" ariaLabel="Añadir test" />
      </div>
      <ul className="af__quant">
        {quant.map((q, i) => (
          <li key={q.testDefinitionId} className="af__quant-row">
            <span className="af__quant-name" title={q.name}>{q.name}</span>
            {written(q.prev) && <span className="af__quant-prev">antes {q.prev}</span>}
            <input className="af__input" inputMode="decimal" value={q.value ?? ''} aria-label={`Valor de ${q.name}`} onChange={e => onChange(i, { value: e.target.value })} />
            <span className="af__quant-unit">{q.unit}</span>
            <input type="date" className="af__input" value={q.date || ''} aria-label={`Fecha de ${q.name}`} onChange={e => onChange(i, { date: e.target.value })} />
            <button type="button" className="af__icon-btn" aria-label={`Quitar ${q.name}`} title="Quitar" onClick={() => onRemove(i)}><Trash2 size={15} aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Primera valoración sin nada anterior: se copia a texto lo que ya había en la
// anamnesis y en los objetivos y limitantes de la fase 9c (sin borrar nada).
async function legacyPrefill(clientId) {
  const out = { injuries: {}, goals: {}, start: {} };
  try {
    const [anam, goals, lims] = await Promise.all([
      storage.getAnamnesisByClientId(clientId), storage.getClientGoals(clientId), storage.getClientLimitations(clientId),
    ]);
    const real = (t) => (t && t.trim() && t.trim().toLowerCase() !== 'ninguna' ? t.trim() : '');
    out.injuries.current = real(anam?.currentInjuries);
    out.injuries.previous = real(anam?.previousInjuries);
    out.start.shortTerm = real(anam?.shortTermGoals);
    out.goals.text = goals.filter(g => g.status === 'active')
      .map(g => [g.title, g.targetText].filter(Boolean).join(': ')).filter(Boolean).join('\n');
    out.start.other = lims.filter(l => l.status === 'active')
      .map(l => [l.title, l.zone, l.note].filter(Boolean).join(' · ')).filter(Boolean).join('\n');
  } catch (err) {
    console.warn('No se pudieron leer los datos anteriores', err);
  }
  return out;
}

export default function AssessmentForm({ client, options, onClose, onSaved }) {
  const [doc, setDoc] = useState(null);
  const [defs, setDefs] = useState([]);
  const [partIdx, setPartIdx] = useState(options?.section ? partIndexOf(options.section) : 0);
  // Campos antiguos con contenido al abrir: siguen a la vista aunque se vacíen al editar.
  const [extras, setExtras] = useState([]);
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('idle'); // idle | pending | saving | saved
  const [saving, setSaving] = useState(false);
  const dirty = useRef(false);
  const docRef = useRef(null);
  const timer = useRef(null);

  // Carga: borrador abierto, valoración que se edita o una nueva a partir de la anterior.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [list, definitions, testResults] = await Promise.all([storage.getAssessments(client.id), storage.getTestDefinitions(), storage.getTestResults(client.id)]);
      if (cancelled) return;
      setDefs(definitions);
      setResults(testResults);
      const last = latestAssessment(list);
      const draft = draftAssessment(list);
      let start;
      if (options?.section && last) {
        start = assessmentForEdit(last, client);
      } else if (draft) {
        start = assessmentForEdit(draft, client);
      } else {
        const base = newAssessmentFrom(last, client);
        if (!last) {
          const legacy = await legacyPrefill(client.id);
          Object.keys(legacy).forEach(id => {
            Object.entries(legacy[id]).forEach(([k, v]) => { if (v && !base.sections[id][k]) base.sections[id][k] = v; });
          });
        }
        // Los tests se copian sin valor: los resultados anteriores no se tocan.
        base.quant = quantForNew(base.quant, todayKey());
        start = { id: null, status: 'draft', date: null, ...base };
      }
      if (cancelled) return;
      docRef.current = start;
      setExtras(sectionById('start').fields.filter(f => f.extra && written(start.sections.start?.[f.key])).map(f => f.key));
      setDoc(start);
    })().catch(err => { console.error(err); toast.error('No se pudo abrir la valoración'); onClose(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client.id]);

  const persist = useCallback(async () => {
    clearTimeout(timer.current);
    if (!dirty.current || !docRef.current) return docRef.current;
    dirty.current = false;
    setStatus('saving');
    const current = docRef.current;
    if (!current.id) current.id = crypto.randomUUID();
    try {
      const saved = await storage.saveAssessment(client.id, current);
      // Sobre lo último escrito: puede haber cambiado mientras se guardaba.
      docRef.current = { ...docRef.current, createdAt: saved.createdAt, createdBy: saved.createdBy };
      setStatus(dirty.current ? 'pending' : 'saved');
    } catch (err) {
      console.error('Error guardando el borrador', err);
      dirty.current = true;
      setStatus('idle');
      toast.error('No se pudo guardar el borrador');
    }
    return docRef.current;
  }, [client.id]);

  const update = (mutate) => {
    const next = { ...docRef.current, sections: { ...docRef.current.sections }, quant: [...docRef.current.quant] };
    mutate(next);
    docRef.current = next;
    setDoc(next);
    dirty.current = true;
    setStatus('pending');
    clearTimeout(timer.current);
    timer.current = setTimeout(persist, AUTOSAVE_MS);
  };
  // Al salir por otro sitio (el menú, atrás) también se guarda lo pendiente.
  useEffect(() => () => { persist(); }, [persist]);

  // Desde el lápiz de una tarjeta: el cursor va directo a su campo.
  const ready = !!doc;
  useEffect(() => {
    if (!ready || !options?.field) return;
    const el = document.getElementById(fieldId(options.section, options.field));
    if (!el) return;
    el.focus();
    if (el.setSelectionRange && el.type !== 'date') el.setSelectionRange(el.value.length, el.value.length);
  }, [ready, options]);

  const setField = (sid, key, value) => update(d => { d.sections[sid] = { ...d.sections[sid], [key]: value }; });
  const setQuant = (i, patch) => update(d => { d.quant[i] = { ...d.quant[i], ...patch }; });

  const close = async () => {
    await persist();
    if (docRef.current?.id && docRef.current.status === 'draft') toast.success('Borrador guardado: puedes seguir cuando quieras');
    onClose(true);
  };

  useBackClose(() => { if (!saving) close(); });

  const finish = async () => {
    if (saving) return;
    setSaving(true);
    // Nada de guardar el borrador a la vez: pisaría la valoración ya guardada.
    clearTimeout(timer.current);
    dirty.current = false;
    if (!docRef.current.id) docRef.current.id = crypto.randomUUID();
    try {
      const d = docRef.current;
      // Datos personales y deporte: actualizan la ficha del cliente.
      const patched = await storage.saveClient({ ...client, ...clientPatch(d) });
      // Tests escritos: pasan a test_results (los mismos que ya alimentan tablas y gráficas).
      const quant = [];
      for (const q of d.quant) {
        const raw = String(q.value ?? '').trim();
        if (!raw) { quant.push(q); continue; }
        const num = parseQuantValue(raw);
        const res = await storage.saveTestResult({
          id: q.resultId || undefined,
          clientId: String(client.id),
          testDefinitionId: q.testDefinitionId,
          performedAt: new Date(`${q.date || todayKey()}T12:00:00`).toISOString(),
          numericValue: num,
          textValue: num === null ? raw : null,
          booleanValue: null,
          unit: q.unit || '',
          attemptNumber: 1,
          observations: '',
        });
        quant.push({ ...q, resultId: res.id });
        // Si algo falla después, al reintentar no se duplica este resultado.
        docRef.current = { ...docRef.current, quant: docRef.current.quant.map(x => (x.testDefinitionId === q.testDefinitionId ? { ...x, resultId: res.id } : x)) };
      }
      const now = new Date().toISOString();
      const final = { ...d, quant, status: 'saved', date: d.status === 'saved' && d.date ? d.date : todayKey(), savedAt: now };
      const saved = await storage.saveAssessment(client.id, final);
      dirty.current = false;
      toast.success('Valoración guardada');
      onSaved(saved, patched);
    } catch (err) {
      console.error('Error guardando la valoración', err);
      toast.error('No se pudo guardar la valoración. Inténtalo otra vez.');
      dirty.current = true;
      setSaving(false);
    }
  };

  const part = PARTS[partIdx];
  const used = useMemo(() => new Set((doc?.quant || []).map(q => String(q.testDefinitionId))), [doc]);
  const defOptions = useMemo(() => defs.filter(d => !used.has(String(d.id))).map(d => ({ value: String(d.id), label: d.name })), [defs, used]);

  if (!doc) return <div className="af af--loading" role="status">Abriendo valoración…</div>;

  const statusText = status === 'saving' ? 'Guardando…' : status === 'pending' ? 'Escribiendo…'
    : status === 'saved' ? (doc.status === 'saved' ? 'Cambios guardados' : 'Borrador guardado')
      : doc.id && doc.status === 'draft' ? 'Borrador' : '';
  const name = [client.firstName, client.lastName].filter(Boolean).join(' ');
  const addTest = (defId) => {
    const def = defs.find(d => String(d.id) === String(defId));
    if (!def) return;
    // El último resultado de ese test, para tenerlo a la vista.
    const last = results.filter(x => String(x.testDefinitionId) === String(def.id) && (x.numericValue ?? x.textValue ?? null) !== null)
      .sort((x, y) => String(y.performedAt || y.createdAt || '').localeCompare(String(x.performedAt || x.createdAt || '')))[0];
    const prev = last ? String(last.numericValue ?? last.textValue).replace('.', ',') : '';
    update(d => { d.quant.push({ testDefinitionId: String(def.id), name: def.name, unit: def.defaultUnit || def.unit || '', value: '', date: todayKey(), prev }); });
  };

  const field = (sid, key) => <Field key={key} sectionId={sid} fieldKey={key} value={doc.sections[sid]?.[key]} onChange={v => setField(sid, key, v)} />;

  return (
    <div className="af">
      <header className="af__bar">
        <h1 className="af__title">{options?.section && doc.status === 'saved' ? 'Editar valoración' : 'Crear valoración'} · {name}</h1>
        <span className="af__status" role="status">{statusText}</span>
        <div className="af__actions">
          <button type="button" className="af__btn" onClick={close}>Cancelar</button>
          <button type="button" className="af__btn" aria-label="Anterior" disabled={partIdx === 0} onClick={() => setPartIdx(partIdx - 1)}><ChevronLeft size={15} aria-hidden="true" /><span>Anterior</span></button>
          <button type="button" className="af__btn" aria-label="Siguiente" disabled={partIdx === PARTS.length - 1} onClick={() => setPartIdx(partIdx + 1)}><span>Siguiente</span><ChevronRight size={15} aria-hidden="true" /></button>
          <button type="button" className="af__btn af__btn--primary" disabled={saving} onClick={finish}>{saving ? 'Guardando…' : 'Guardar y generar PDF'}</button>
        </div>
      </header>

      <div className="af__body">
        <nav className="af__menu" aria-label="Partes de la valoración">
          {PARTS.map((p, i) => {
            const done = partHasContent(doc, p);
            return (
              <button key={p.id} type="button" className={`af__menu-item ${i === partIdx ? 'is-active' : ''}`} aria-current={i === partIdx ? 'step' : undefined} onClick={() => setPartIdx(i)}>
                <span className={`af__menu-num ${done ? 'is-done' : ''}`}>{done ? <Check size={13} strokeWidth={2.75} aria-label="Con contenido" /> : i + 1}</span>
                <span className="af__menu-label">{p.label}</span>
              </button>
            );
          })}
        </nav>

        <section key={part.id} className={`af__part af__part--${part.id}`} aria-label={part.label}>
          {COLUMNS[part.id]?.map(col => (
            <div key={col.section} className="af__col" role="group" aria-labelledby={`af-col-${col.section}`}>
              <h2 id={`af-col-${col.section}`} className="af__col-title">{sectionById(col.section).label}</h2>
              {col.rows.map(keys => (keys.length === 1 ? field(col.section, keys[0])
                : <div key={keys[0]} className="af__pair">{keys.map(k => field(col.section, k))}</div>))}
            </div>
          ))}
          {part.id === 'functional' && (
            <>
              {['gait', 'posture', 'globalTests', 'otherTests', 'analyticTests'].map(k => field('functional', k))}
              <QuantBox quant={doc.quant} options={defOptions} onAdd={addTest} onChange={setQuant} onRemove={i => update(d => { d.quant.splice(i, 1); })} />
            </>
          )}
          {part.id === 'notes' && ['biomechanical', 'shortTerm', 'correctives', ...extras].map(k => field('start', k))}
        </section>
      </div>
    </div>
  );
}
