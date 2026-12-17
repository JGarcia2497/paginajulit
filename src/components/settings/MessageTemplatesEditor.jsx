import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { storage } from '../../services/storage';
import { toast } from '../../utils/toast';
import { DEFAULT_TEMPLATES, PLACEHOLDERS, TEMPLATE_KEYS, TEMPLATE_META, fillTemplate } from '../../utils/messages';
import { resetMessageTemplates } from '../../hooks/useMessageTemplates';
import './MessageTemplatesEditor.css';

/* Ajustes › Catálogos › Plantillas de mensaje: tres textos editables con los
   huecos {nombre}, {sesión} y {día}. Se usan en los botones WhatsApp y Email
   (nada se envía solo). Vienen con un texto por defecto que se puede restaurar. */
export default function MessageTemplatesEditor() {
  const [tpl, setTpl] = useState(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const refs = useRef({});

  useEffect(() => {
    storage.getMessageTemplates().then(t => { setTpl(t); setSaved(JSON.stringify(t)); });
  }, []);

  if (!tpl) return <p className="mte__state" role="status">Cargando…</p>;
  const dirty = JSON.stringify(tpl) !== saved;

  const insert = (key, token) => {
    const el = refs.current[key];
    const start = el ? el.selectionStart : tpl[key].length;
    const end = el ? el.selectionEnd : tpl[key].length;
    setTpl(t => ({ ...t, [key]: t[key].slice(0, start) + token + t[key].slice(end) }));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + token.length, start + token.length); });
  };

  const save = async () => {
    setBusy(true);
    try {
      const clean = await storage.saveMessageTemplates(tpl);
      setTpl(clean);
      setSaved(JSON.stringify(clean));
      resetMessageTemplates(clean);
      toast.success('Plantillas guardadas');
    } catch (err) {
      toast.error('No se pudieron guardar: ' + err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mte">
      <p className="mte__hint">Huecos que se rellenan solos: <code>{'{nombre}'}</code> (nombre del cliente), <code>{'{sesión}'}</code> y <code>{'{día}'}</code>. Si un dato no existe, el hueco se queda vacío.</p>
      {TEMPLATE_KEYS.map(key => (
        <section key={key} className="settings__card mte__card">
          <div className="mte__head">
            <h3 className="settings__card-title">{TEMPLATE_META[key].label}</h3>
            <span className="mte__help">{TEMPLATE_META[key].help}</span>
          </div>
          <label className="sr-only" htmlFor={`mte-${key}`}>Texto de la plantilla {TEMPLATE_META[key].label}</label>
          <textarea id={`mte-${key}`} ref={el => { refs.current[key] = el; }} className="el__input el__input--textarea mte__text" rows="3" maxLength={1000}
            value={tpl[key]} onChange={e => setTpl(t => ({ ...t, [key]: e.target.value }))} />
          <div className="mte__tools">
            <span className="mte__insert">
              Insertar:
              {PLACEHOLDERS.map(ph => (
                <button key={ph} type="button" className="mte__chip" onClick={() => insert(key, ph)}>{ph}</button>
              ))}
            </span>
            <button type="button" className="mte__restore" onClick={() => setTpl(t => ({ ...t, [key]: DEFAULT_TEMPLATES[key] }))}
              disabled={tpl[key] === DEFAULT_TEMPLATES[key]}>
              <RotateCcw size={13} strokeWidth={2} aria-hidden="true" /> Restaurar
            </button>
          </div>
          <p className="mte__preview"><strong>Ejemplo:</strong> {fillTemplate(tpl[key], { nombre: 'Aitor', sesion: 'Fuerza A', dia: 'jueves 17 de diciembre' })}</p>
        </section>
      ))}
      <div className="mte__actions">
        <button type="button" className="el__btn el__btn--primary" onClick={save} disabled={!dirty || busy}>
          <Save size={15} strokeWidth={1.75} aria-hidden="true" />
          {busy ? 'Guardando…' : 'Guardar plantillas'}
        </button>
      </div>
    </div>
  );
}
