import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { storage } from '../../services/storage';
import FilterSelect from '../ui/FilterSelect';
import { toast } from '../../utils/toast';
import {
  SECTIONS, sectionById, sectionHasContent, newAssessmentFrom, clientPatch,
  latestAssessment, draftAssessment, todayKey, parseQuantValue, emptyAssessment, fillFromClient,
} from '../../utils/assessments';
import './assessment.css';

/* Formulario "Crear valoración" (fase 9d · parte 4): pantalla completa dentro
   de la ficha. Todo es texto libre. Se guarda solo como borrador mientras se
   escribe; "Guardar y generar PDF" la marca como guardada. */

const AUTOSAVE_MS = 1200;

function AutoTextarea({ id, value, onChange, placeholder }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return <textarea ref={ref} id={id} className="af__input af__textarea" rows={2} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />;
}

function FieldInput({ field, id, value, onChange }) {
  const v = value ?? '';
  if (field.kind === 'date') return <input id={id} type="date" className="af__input" value={v} onChange={e => onChange(e.target.value)} />;
  if (field.kind === 'gender') {
    return (
      <select id={id} className="af__input" value={v} onChange={e => onChange(e.target.value)}>
        <option value="">Sin indicar</option>
        <option value="male">Masculino</option>
        <option value="female">Femenino</option>
        <option value="other">Otro</option>
      </select>
    );
  }
  if (field.kind === 'readonly') return <input id={id} type="text" className="af__input" value={v} readOnly />;
  if (field.kind === 'text') return <input id={id} type="text" className="af__input" value={v} placeholder={field.placeholder} onChange={e => onChange(e.target.value)} />;
  return <AutoTextarea id={id} value={v} placeholder={field.placeholder} onChange={onChange} />;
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
  const [sectionId, setSectionId] = useState(options?.section || 'personal');
  const [status, setStatus] = useState('idle'); // idle | pending | saving | saved
  const [saving, setSaving] = useState(false);
  const dirty = useRef(false);
  const docRef = useRef(null);
  const timer = useRef(null);

  // Carga: borrador abierto, valoración que se edita o una nueva a partir de la anterior.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [list, definitions] = await Promise.all([storage.getAssessments(client.id), storage.getTestDefinitions()]);
      if (cancelled) return;
      setDefs(definitions);
      const last = latestAssessment(list);
      const draft = draftAssessment(list);
      let start;
      if (options?.section && last) {
        start = { ...last, sections: fillFromClient({ ...emptyAssessment().sections, ...last.sections }, client), quant: (last.quant || []).map(q => ({ ...q })) };
      } else if (draft) {
        start = { ...draft, sections: fillFromClient({ ...emptyAssessment().sections, ...draft.sections }, client) };
      } else {
        const base = newAssessmentFrom(last, client);
        if (!last) {
          const legacy = await legacyPrefill(client.id);
          Object.keys(legacy).forEach(id => {
            Object.entries(legacy[id]).forEach(([k, v]) => { if (v && !base.sections[id][k]) base.sections[id][k] = v; });
          });
        }
        // Los tests se copian sin valor: los resultados anteriores no se tocan.
        base.quant = base.quant.map(q => ({ testDefinitionId: q.testDefinitionId, name: q.name, unit: q.unit, value: '', date: todayKey(), prev: q.value ?? '' }));
        start = { id: null, status: 'draft', date: null, ...base };
      }
      if (cancelled) return;
      docRef.current = start;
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
      docRef.current = { ...current, createdAt: saved.createdAt, createdBy: saved.createdBy };
      setStatus('saved');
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
  useEffect(() => () => clearTimeout(timer.current), []);

  const setField = (sid, key, value) => update(d => { d.sections[sid] = { ...d.sections[sid], [key]: value }; });
  const setQuant = (i, patch) => update(d => { d.quant[i] = { ...d.quant[i], ...patch }; });

  const close = async () => {
    await persist();
    if (docRef.current?.id && docRef.current.status === 'draft') toast.success('Borrador guardado: puedes seguir cuando quieras');
    onClose(true);
  };

  const finish = async () => {
    if (saving) return;
    setSaving(true);
    try {
      let d = docRef.current;
      d = { ...d, id: d.id || crypto.randomUUID() };
      // Apartados 1 y 2: actualizan la ficha del cliente.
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
      }
      const now = new Date().toISOString();
      const final = { ...d, quant, status: 'saved', date: d.status === 'saved' && d.date ? d.date : todayKey(), savedAt: now };
      const saved = await storage.saveAssessment(client.id, final);
      dirty.current = false;
      clearTimeout(timer.current);
      toast.success('Valoración guardada');
      onSaved(saved, patched);
    } catch (err) {
      console.error('Error guardando la valoración', err);
      toast.error('No se pudo guardar la valoración. Inténtalo otra vez.');
      setSaving(false);
    }
  };

  const idx = SECTIONS.findIndex(s => s.id === sectionId);
  const section = sectionById(sectionId);
  const used = useMemo(() => new Set((doc?.quant || []).map(q => String(q.testDefinitionId))), [doc]);
  const defOptions = useMemo(() => defs.filter(d => !used.has(String(d.id))).map(d => ({ value: String(d.id), label: d.name })), [defs, used]);

  if (!doc) return <div className="af af--loading" role="status">Abriendo valoración…</div>;

  const statusText = status === 'saving' ? 'Guardando…' : status === 'pending' ? 'Escribiendo…'
    : doc.status === 'saved' ? 'Cambios guardados automáticamente' : 'Borrador guardado automáticamente';
  const name = [client.firstName, client.lastName].filter(Boolean).join(' ');
  const addTest = (defId) => {
    const def = defs.find(d => String(d.id) === String(defId));
    if (!def) return;
    update(d => { d.quant.push({ testDefinitionId: String(def.id), name: def.name, unit: def.defaultUnit || def.unit || '', value: '', date: todayKey() }); });
  };

  return (
    <div className="af">
      <header className="af__bar">
        <h1 className="af__title">{options?.section && doc.status === 'saved' ? 'Editar valoración' : 'Crear valoración'} · {name}</h1>
        <span className="af__status" role="status">{statusText}</span>
        <button type="button" className="af__cancel" onClick={close}>Cancelar</button>
      </header>

      <div className="af__body">
        <nav className="af__menu" aria-label="Apartados de la valoración">
          {SECTIONS.map((s, i) => (
            <button key={s.id} type="button" className={`af__menu-item ${s.id === sectionId ? 'is-active' : ''}`} aria-current={s.id === sectionId ? 'step' : undefined} onClick={() => setSectionId(s.id)}>
              <span className="af__menu-num">{i + 1}</span>
              <span className="af__menu-label">{s.label}</span>
              {sectionHasContent(doc, s.id) && <Check size={14} className="af__check" aria-label="con contenido" />}
            </button>
          ))}
        </nav>

        <section className="af__section" aria-labelledby="af-section-title">
          <h2 id="af-section-title" className="af__section-title">{idx + 1}. {section.label}</h2>
          {sectionId === 'quant' ? (
            <div className="af__quant">
              <FilterSelect value={null} onChange={addTest} options={defOptions} placeholder="Añadir un test del catálogo" searchPlaceholder="Buscar test…" ariaLabel="Añadir un test" clearable={false} className="af__quant-add" />
              {doc.quant.length === 0 && <p className="af__hint">Elige los tests que has medido. Se guardan en el seguimiento del deportista.</p>}
              {doc.quant.map((q, i) => (
                <div key={q.testDefinitionId} className="af__quant-row">
                  <span className="af__quant-name">{q.name}</span>
                  <label className="af__quant-field">
                    <span className="af__label">Valor{q.unit ? ` (${q.unit})` : ''}</span>
                    <input className="af__input" inputMode="decimal" value={q.value ?? ''} placeholder={q.prev !== undefined && q.prev !== '' ? `Anterior: ${q.prev}` : 'Ej.: 85'} onChange={e => setQuant(i, { value: e.target.value })} />
                  </label>
                  <label className="af__quant-field">
                    <span className="af__label">Fecha</span>
                    <input type="date" className="af__input" value={q.date || ''} onChange={e => setQuant(i, { date: e.target.value })} />
                  </label>
                  <button type="button" className="af__icon-btn" aria-label={`Quitar ${q.name}`} onClick={() => update(d => { d.quant.splice(i, 1); })}><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
          ) : (
            <div className="af__fields">
              {section.fields.filter(f => !f.extra || String(doc.sections[sectionId]?.[f.key] ?? '').trim() !== '').map(f => (
                <div key={f.key} className={`af__field ${f.kind === 'date' || f.kind === 'gender' || f.kind === 'text' || f.kind === 'readonly' ? 'af__field--short' : ''}`}>
                  <label className="af__label" htmlFor={`af-${sectionId}-${f.key}`}>{f.label}</label>
                  <FieldInput field={f} id={`af-${sectionId}-${f.key}`} value={doc.sections[sectionId]?.[f.key]} onChange={v => setField(sectionId, f.key, v)} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <footer className="af__footer">
        <span className="af__count">{idx + 1} de {SECTIONS.length} apartados</span>
        <div className="af__nav">
          <button type="button" className="af__btn" disabled={idx === 0} onClick={() => setSectionId(SECTIONS[idx - 1].id)}><ChevronLeft size={16} /> Anterior</button>
          <button type="button" className="af__btn" disabled={idx === SECTIONS.length - 1} onClick={() => setSectionId(SECTIONS[idx + 1].id)}>Siguiente <ChevronRight size={16} /></button>
          <button type="button" className="af__btn af__btn--primary" disabled={saving} onClick={finish}>{saving ? 'Guardando…' : 'Guardar y generar PDF'}</button>
        </div>
      </footer>
    </div>
  );
}
