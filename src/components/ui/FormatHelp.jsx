import { useState, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { mixedFormatHelp } from '../../utils/cardioZones';
import './FormatHelp.css';

/* Explicación desplegable del formato de un bloque mixto (Por rondas, Por
   tiempo, AMRAP, EMOM). Cerrada por defecto; en el PDF va escrita siempre. */
export default function FormatHelp({ block, className = '' }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={`fhelp ${className}`}>
      <button type="button" className="fhelp__btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}>
        ¿Cómo funciona?
        <ChevronDown size={13} strokeWidth={2} aria-hidden="true" className={open ? 'fhelp__rot' : ''} />
      </button>
      {open && <p id={id} className="fhelp__text">{mixedFormatHelp(block)}</p>}
    </div>
  );
}
