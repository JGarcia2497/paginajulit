import { Link, useNavigate } from 'react-router-dom';
import { toast } from '../../utils/toast';
import { Mail, MessageCircle } from 'lucide-react';
import { useMessageTemplates } from '../../hooks/useMessageTemplates';
import { fillTemplate, whatsappUrl, mailtoUrl, whatsappNumber, hasEmail } from '../../utils/messages';
import './MessageButtons.css';

/* Botones pequeños "WhatsApp" y "Email" con el mensaje ya escrito. No envían
   nada: abren wa.me o el programa de correo. Si falta el teléfono o el correo
   del cliente, lo dice en una línea corta con enlace a completarlo (Valoración
   › Información personal y deporte).
   - template: 'free' | 'sessionMissed' | 'sessionAssigned'
   - vars: { sesion, dia }
   - round: dos iconos redondos, grises y sin texto (cabecera de la ficha); si falta el dato, avisa en un toast y lleva a completarlo
   - compact: solo iconos (la línea de "falta" pasa a ser el tooltip del icono) */
export default function MessageButtons({ client, template = 'free', vars = {}, compact = false, round = false, className = '' }) {
  const navigate = useNavigate();
  const templates = useMessageTemplates();
  if (!client) return null;
  const name = client.firstName || '';
  const text = fillTemplate(templates[template], { nombre: name, sesion: vars.sesion || '', dia: vars.dia || '' });
  const fullName = `${client.firstName || ''} ${client.lastName || ''}`.trim();
  const wa = whatsappUrl(client.phone, text);
  const mail = mailtoUrl(client.email, text, template === 'free' ? '' : 'Entrenamiento');
  const fix = `/coach/clients?cliente=${encodeURIComponent(client.id)}&tab=valoracion`;
  const missing = [!whatsappNumber(client.phone) && 'el teléfono', !hasEmail(client.email) && 'el correo'].filter(Boolean);

  if (round) {
    const item = (href, Icon, label, kind) => {
      const need = kind === 'wa' ? 'el teléfono' : 'el correo';
      return href ? (
        <a className="msgb__round" href={href} target={kind === 'wa' ? '_blank' : undefined} rel="noopener noreferrer"
          aria-label={`${label} a ${fullName}`} title={`${label} a ${fullName}`}>
          <Icon size={15} strokeWidth={2} aria-hidden="true" />
        </a>
      ) : (
        <button type="button" className="msgb__round msgb__round--off" aria-label={`${label}: falta ${need}`} title={`${label}: falta ${need}`}
          onClick={() => { toast.info(`Falta ${need} de ${name || 'este deportista'}. Complétalo en Valoración › Información personal y deporte.`); navigate(fix); }}>
          <Icon size={15} strokeWidth={2} aria-hidden="true" />
        </button>
      );
    };
    return (
      <span className={`msgb msgb--round ${className}`}>
        {item(wa, MessageCircle, 'WhatsApp', 'wa')}
        {item(mail, Mail, 'Email', 'mail')}
      </span>
    );
  }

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
