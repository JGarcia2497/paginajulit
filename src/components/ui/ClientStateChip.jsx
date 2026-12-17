import { clientStateOf, clientStateLabel } from '../../utils/clientState';
import './ClientStateChip.css';

/* Chip gris pequeño con el estado del cliente; no sale si está Activo. */
export default function ClientStateChip({ client, className = '' }) {
  if (clientStateOf(client) === 'active') return null;
  return <span className={`cstate ${className}`}>{clientStateLabel(client)}</span>;
}
