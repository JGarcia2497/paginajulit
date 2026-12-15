import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { storage } from '../../services/storage';
import { toast } from '../../utils/toast';
import FilterSelect from '../ui/FilterSelect';
import { DAY_NAMES, QUESTION_TYPES, MAX_QUESTIONS, defaultCheckinTemplate, normalizeTemplate } from '../../utils/checkins';
import { WELLNESS_ITEMS } from '../../utils/wellness';
import './CheckinTemplateEditor.css';

const DAY_OPTIONS = DAY_NAMES.map((n, i) => ({ value: i, label: n.charAt(0).toUpperCase() + n.slice(1) }));
const TYPE_OPTIONS = QUESTION_TYPES.map(t => ({ value: t.value, label: t.label }));

const ADD_OPTIONS = [
  { value: 'scale', label: 'Escala 1-5' },
  { value: 'yesno', label: 'Sí / no' },
  { value: 'choice', label: 'Elegir una opción' },
  { value: 'text', label: 'Texto corto' },
  { value: 'weight', label: 'Peso corporal (kg)' },
  { value: 'perimeter', label: 'Perímetro (cm)' },
  { value: 'number', label: 'Otro número' },
];

const newId = () => `p${Math.random().toString(36).slice(2, 8)}`;

function blankQuestion(kind) {
  switch (kind) {
    case 'scale': return { id: newId(), type: 'scale', label: 'Nueva pregunta', required: true };
    case 'yesno': return { id: newId(), type: 'yesno', label: 'Nueva pregunta', required: true };
    case 'choice': return { id: newId(), type: 'choice', label: 'Nueva pregunta', required: true, options: ['Opción 1', 'Opción 2'] };
    case 'text': return { id: newId(), type: 'text', label: 'Nueva pregunta', required: false };
    case 'weight': return { id: newId(), type: 'number', label: 'Peso corporal', unit: 'kg', required: false, special: 'weight' };
    case 'perimeter': return { id: newId(), type: 'number', label: 'Perímetro de cintura', unit: 'cm', required: false };
    default: return { id: newId(), type: 'number', label: 'Nueva medida', unit: '', required: false };
  }
}

/* Ajustes › Catálogos › Check-in: el día en que se abre y las preguntas que
   ve el deportista (escala 1-5, sí/no, elegir una, número y texto corto). Las
   escalas marcadas como "Bienestar" forman la primera pantalla y alimentan la
   gráfica de bienestar. */
export default function CheckinTemplateEditor() {
  const [template, setTemplate] = useState(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    storage.getCheckinTemplate().then(t => { setTemplate(t); setSaved(JSON.stringify(t)); });
  }, []);

  if (!template) return <p className="ctp__state" role="status">Cargando…</p>;
  const dirty = JSON.stringify(template) !== saved;

  const setQ = (i, patch) => setTemplate(t => ({ ...t, questions: t.questions.map((q, k) => (k === i ? { ...q, ...patch } : q)) }));
  const move = (i, dir) => setTemplate(t => {
    const qs = [...t.questions];
    const j = i + dir;
    if (j < 0 || j >= qs.length) return t;
    [qs[i], qs[j]] = [qs[j], qs[i]];
    return { ...t, questions: qs };
  });
  const remove = (i) => {
    const q = template.questions[i];
    if (q.wellness && !window.confirm(`"${q.label}" alimenta la gráfica de bienestar. ¿Quitarla de todos modos?`)) return;
    setTemplate(t => ({ ...t, questions: t.questions.filter((_, k) => k !== i) }));
  };
  const changeType = (i, type) => {
    const q = template.questions[i];
    const next = { id: q.id, type, label: q.label, required: type === 'text' || type === 'number' ? false : true };
    if (type === 'choice') next.options = ['Opción 1', 'Opción 2'];
    if (type === 'number') next.unit = '';
    setTemplate(t => ({ ...t, questions: t.questions.map((x, k) => (k === i ? next : x)) }));
  };
  const add = (kind) => {
    if (template.questions.length >= MAX_QUESTIONS) { toast.error(`Máximo ${MAX_QUESTIONS} preguntas.`); return; }
    setTemplate(t => ({ ...t, questions: [...t.questions, blankQuestion(kind)] }));
  };

  const save = async () => {
    const clean = normalizeTemplate(template);
    if (clean.questions.length === 0) { toast.error('Añade al menos una pregunta.'); return; }
    setBusy(true);
    try {
      const out = await storage.saveCheckinTemplate(clean);
      setTemplate(out);
      setSaved(JSON.stringify(out));
      toast.success('Plantilla guardada');
    } catch (err) {
      toast.error('No se pudo guardar: ' + err.message);
    } finally {
      setBusy(false);
    }
  };

  const restore = () => {
    if (!window.confirm('¿Volver a la plantilla por defecto? Se pierden tus cambios sin guardar.')) return;
    setTemplate(defaultCheckinTemplate());
  };

  return (
    <div className="ctp">
      <div className="ctp__toolbar">
        <label className="ctp__day">
          <span>Se abre el</span>
          <FilterSelect
            className="fsel--field"
            clearable={false}
            ariaLabel="Día en que se abre el check-in"
            value={template.dayOfWeek}
            options={DAY_OPTIONS}
            onChange={(v) => setTemplate(t => ({ ...t, dayOfWeek: Number(v) }))}
          />
        </label>
        <div className="ctp__actions">
          <button type="button" className="el__btn el__btn--ghost ctp__btn" onClick={restore}>
            <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />
            Por defecto
          </button>
          <button type="button" className="el__btn el__btn--primary ctp__btn" onClick={save} disabled={!dirty || busy}>
            <Save size={15} strokeWidth={2} aria-hidden="true" />
            {busy ? 'Guardando…' : 'Guardar plantilla'}
          </button>
        </div>
      </div>

      <ol className="ctp__list">
        {template.questions.map((q, i) => {
          const wellnessLabel = q.wellness ? WELLNESS_ITEMS.find(w => w.key === q.wellness)?.label : '';
          return (
            <li key={q.id} className="ctp__q">
              <div className="ctp__q-main">
                <span className="ctp__num" aria-hidden="true">{i + 1}</span>
                <input
                  type="text"
                  className="el__input ctp__label"
                  aria-label={`Texto de la pregunta ${i + 1}`}
                  value={q.label}
                  maxLength={120}
                  onChange={e => setQ(i, { label: e.target.value })}
                />
                {q.wellness
                  ? <span className="ctp__chip" title="Forma parte de la primera pantalla y de la gráfica de bienestar">Bienestar · {wellnessLabel}</span>
                  : (
                    <FilterSelect
                      className="fsel--field ctp__type"
                      clearable={false}
                      ariaLabel={`Tipo de la pregunta ${i + 1}`}
                      value={q.type}
                      options={TYPE_OPTIONS}
                      onChange={(v) => changeType(i, v)}
                    />
                  )}
                <label className="ctp__req" title="Si no es obligatoria, el deportista puede dejarla en blanco">
                  <input type="checkbox" checked={!!q.required} onChange={e => setQ(i, { required: e.target.checked })} />
                  Obligatoria
                </label>
                <span className="ctp__tools">
                  <button type="button" className="ctp__icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Subir la pregunta ${i + 1}`}><ArrowUp size={15} strokeWidth={2} aria-hidden="true" /></button>
                  <button type="button" className="ctp__icon" onClick={() => move(i, 1)} disabled={i === template.questions.length - 1} aria-label={`Bajar la pregunta ${i + 1}`}><ArrowDown size={15} strokeWidth={2} aria-hidden="true" /></button>
                  <button type="button" className="ctp__icon ctp__icon--danger" onClick={() => remove(i)} aria-label={`Quitar la pregunta ${i + 1}`}><Trash2 size={15} strokeWidth={2} aria-hidden="true" /></button>
                </span>
              </div>
              {q.type === 'yesno' && (
                <div className="ctp__extra">
                  <label>Si responde que sí, preguntar
                    <input type="text" className="el__input" maxLength={120} placeholder="ej. ¿En qué zona? (vacío: nada)" value={q.followUp || ''} onChange={e => setQ(i, { followUp: e.target.value })} />
                  </label>
                </div>
              )}
              {q.type === 'choice' && (
                <div className="ctp__extra">
                  <label>Opciones (separadas por comas)
                    <input
                      type="text"
                      className="el__input"
                      defaultValue={(q.options || []).join(', ')}
                      key={`${q.id}-${q.type}`}
                      onBlur={e => setQ(i, { options: e.target.value.split(',').map(o => o.trim()).filter(Boolean).slice(0, 8) })}
                    />
                  </label>
                </div>
              )}
              {q.type === 'number' && (
                <div className="ctp__extra">
                  <label>Unidad
                    <input type="text" className="el__input ctp__unit" maxLength={10} value={q.unit || ''} onChange={e => setQ(i, { unit: e.target.value })} />
                  </label>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <div className="ctp__add">
        <Plus size={15} strokeWidth={2.25} aria-hidden="true" />
        <FilterSelect
          className="fsel--field"
          ariaLabel="Añadir pregunta"
          placeholder="Añadir pregunta…"
          value={null}
          clearable={false}
          options={ADD_OPTIONS}
          onChange={(v) => v && add(v)}
        />
      </div>
    </div>
  );
}
