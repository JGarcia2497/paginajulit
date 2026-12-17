import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { subscribeNotifyAssigned } from '../utils/notifyAssigned';
import { formatLongDay } from './today/todayUtils';
import { createFocusTrap } from '../utils/focusTrap';
import { overlayCloseProps } from '../utils/overlayClose';
import MessageButtons from './ui/MessageButtons';
import './NotifyAssignedHost.css';

/* Ventana "Avisar" tras asignar: una fila por cliente con WhatsApp y Email. */
export default function NotifyAssignedHost() {
  const [items, setItems] = useState(null);
  const ref = useRef(null);

  useEffect(() => subscribeNotifyAssigned(setItems), []);
  useEffect(() => {
    if (!items) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setItems(null); };
    document.addEventListener('keydown', onKey);
    const release = ref.current ? createFocusTrap(ref.current, document.activeElement) : undefined;
    return () => { document.removeEventListener('keydown', onKey); release?.(); };
  }, [items]);

  if (!items) return null;
  const close = () => setItems(null);
  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="nasg-title" {...overlayCloseProps(close)}>
      <div className="el__modal nasg" ref={ref} onClick={e => e.stopPropagation()}>
        <div className="el__modal-header nasg__head">
          <h2 id="nasg-title" className="el__modal-title">Avisar al deportista</h2>
          <button type="button" className="nasg__close" onClick={close} aria-label="Cerrar"><X size={18} aria-hidden="true" /></button>
        </div>
        <p className="nasg__help">Se abre el mensaje ya escrito; tú decides si lo envías.</p>
        <ul className="nasg__list">
          {items.map(it => (
            <li key={it.client.id} className="nasg__row">
              <div className="nasg__who">
                <strong>{`${it.client.firstName || ''} ${it.client.lastName || ''}`.trim()}</strong>
                <span>{it.titles.join(', ')} · {it.days.map(formatLongDay).join(' · ')}</span>
              </div>
              <MessageButtons client={it.client} template="sessionAssigned"
                vars={{ sesion: it.titles.join(', '), dia: it.days.map(formatLongDay).join(' y ') }} />
            </li>
          ))}
        </ul>
        <div className="nasg__actions"><button type="button" className="el__btn el__btn--ghost" onClick={close}>Cerrar</button></div>
      </div>
    </div>
  );
}
