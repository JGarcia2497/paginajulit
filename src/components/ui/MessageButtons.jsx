import { Link } from 'react-router-dom';
import { Mail, MessageCircle } from 'lucide-react';
import { useMessageTemplates } from '../../hooks/useMessageTemplates';
import { fillTemplate, whatsappUrl, mailtoUrl, whatsappNumber, hasEmail } from '../../utils/messages';
import './MessageButtons.css';

/* Botones pequeños "WhatsApp" y "Email" con el mensaje ya escrito. No envían
   nada: abren wa.me o el programa de correo. Si falta el teléfono o el correo
   del cliente, lo dice en una línea corta con enlace a completarlo (Valoración
   › Info y datos personales).
   - template: 'free' | 'sessionMissed' | 'sessionAssigned'
   - vars: { sesion, dia }
   - compact: solo iconos (la línea de "falta" pasa a ser el tooltip del icono) */
export default function MessageButtons({ client, template = 'free', vars = {}, compact = false, className = '' }) {
  const templates = useMessageTemplates();
  if (!client) return null;
  const name = client.firstName || '';
  const text = fillTemplate(templates[template], { nombre: name, sesion: vars.sesion || '', dia: vars.dia || '' });
  const fullName = `${client.firstName || ''} ${client.lastName || ''}`.trim();
  const wa = whatsappUrl(client.phone, text);
  const mail = mailtoUrl(client.email, text, template === 'free' ? '' : 'Entrenamiento');
  const fix = `/coach/clients?cliente=${encodeURIComponent(client.id)}&tab=valoracion`;
  const missing = [!whatsappNumber(client.phone) && 'el teléfono', !hasEmail(client.email) && 'el correo'].filter(Boolean);

  const btn = (href, Icon, label, kind) => (href ? (
    <a className={`msgb__btn msgb__btn--${kind}`} href={href} target={kind === 'wa' ? '_blank' : undefined} rel="noopener noreferrer"
      aria-label={`${label} a ${fullName}`} title={`${label} a ${fullName}`}>
      <Icon size={13} strokeWidth={2} aria-hidden="true" />
      {!compact && <span>{label}</span>}
    </a>
  ) : (
    <Link className="msgb__btn msgb__btn--off" to={fix} aria-label={`Falta ${kind === 'wa' ? 'el teléfono' : 'el correo'} de ${fullName}: completar`}
      title={`Falta ${kind === 'wa' ? 'el teléfono' : 'el correo'} · Completar`} onClick={e => e.stopPropagation()}>
      <Icon size={13} strokeWidth={2} aria-hidden="true" />
      {!compact && <span>{label}</span>}
    </Link>
  ));

  return (
    <span className={`msgb ${className}`}>
      <span className="msgb__row">
        {btn(wa, MessageCircle, 'WhatsApp', 'wa')}
        {btn(mail, Mail, 'Email', 'mail')}
      </span>
      {missing.length > 0 && !compact && (
        <span className="msgb__missing">Falta {missing.join(' y ')} · <Link to={fix}>Completar</Link></span>
      )}
    </span>
  );
}
