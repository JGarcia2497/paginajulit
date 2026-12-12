import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Link2, UserPlus } from 'lucide-react';
import FilterSelect from '../ui/FilterSelect';
import { createInvite } from '../../services/invitations';
import { buildInviteLink } from '../../utils/invite';
import { sessionService } from '../../services/session';
import { createFocusTrap } from '../../utils/focusTrap';
import { overlayCloseProps } from '../../utils/overlayClose';
import { clientFullName } from './todayUtils';
import '../calendar/SessionMenu.css';

/* "Invitar cliente" (cabecera de Hoy): elegir una ficha sin cuenta, generar
   el enlace de invitación y copiarlo. Si el cliente aún no tiene ficha, se
   crea en Clientes. */
export default function InviteClientDialog({ clients, onClose }) {
  const navigate = useNavigate();
  const ref = useRef(null);
  const [clientId, setClientId] = useState(null);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const candidates = useMemo(() => clients
    .filter(c => !c.linkedUserId)
    .sort((a, b) => clientFullName(a).localeCompare(clientFullName(b), 'es')), [clients]);
  const client = candidates.find(c => String(c.id) === String(clientId)) || null;

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => (ref.current ? createFocusTrap(ref.current, document.activeElement) : undefined), []);

  const generate = async () => {
    setError('');
    setCopied(false);
    if (!client) return;
    if (!client.email) {
      setError('Esta ficha no tiene email. Añádelo en su ficha (Editar perfil) y vuelve a intentarlo.');
      return;
    }
    setBusy(true);
    try {
      const { token } = await createInvite({
        orgId: client.orgId || sessionService.getOrgId(),
        clientId: String(client.id),
        email: client.email,
      });
      setLink(buildInviteLink(token));
    } catch (err) {
      setError(err.message || 'No se pudo generar la invitación.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError('No se pudo copiar: selecciona el enlace y cópialo.');
    }
  };

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="invite-title" {...overlayCloseProps(onClose)}>
      <div className="el__modal scancel" ref={ref} onClick={e => e.stopPropagation()}>
        <div className="el__modal-header">
          <h2 id="invite-title" className="el__modal-title">Invitar cliente</h2>
        </div>
        <div className="scancel__body">
          {candidates.length === 0 ? (
            <p>Todas las fichas tienen ya cuenta. Crea una ficha nueva para invitar a alguien más.</p>
          ) : (
            <>
              <FilterSelect
                value={clientId}
                onChange={(v) => { setClientId(v); setLink(''); setError(''); }}
                options={candidates.map(c => ({ value: String(c.id), label: clientFullName(c) }))}
                placeholder="Elige el cliente"
                ariaLabel="Cliente al que invitar"
                searchPlaceholder="Buscar cliente…"
              />
              {client && <p className="invite__email">{client.email || 'Sin email en la ficha'}</p>}
              {link && (
                <div className="invite__link">
                  <input className="el__input" readOnly value={link} aria-label="Enlace de invitación" onFocus={e => e.target.select()} />
                  <button type="button" className="el__btn el__btn--primary" onClick={copy}>
                    <Copy size={15} strokeWidth={2} aria-hidden="true" /> {copied ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              )}
              {link && <p className="invite__hint">Caduca en 7 días y solo sirve una vez.</p>}
            </>
          )}
          {error && <p className="invite__error" role="alert">{error}</p>}
        </div>
        <div className="scancel__actions">
          <button type="button" className="el__btn el__btn--ghost invite__new" onClick={() => { onClose(); navigate('/coach/clients?nuevo=1'); }}>
            <UserPlus size={15} strokeWidth={2} aria-hidden="true" /> Nueva ficha
          </button>
          <button type="button" className="el__btn el__btn--ghost" onClick={onClose}>Cerrar</button>
          {candidates.length > 0 && !link && (
            <button type="button" className="el__btn el__btn--primary" onClick={generate} disabled={!client || busy}>
              <Link2 size={15} strokeWidth={2} aria-hidden="true" /> {busy ? 'Generando…' : 'Generar enlace'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
