import { useEffect, useId, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { BLOCK_TYPES } from '../../utils/blockTypes';

/* Botón "+ Añadir bloque debajo" con su menú de tipos (BLOCK_TYPES). El
   bloque nuevo lo inserta quien llama: debajo del bloque seleccionado o, si
   no hay ninguno, al final. `targetName` solo sirve para la pista. */
export default function AddBlockMenu({ onAdd, targetName, className = '' }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const btnRef = useRef(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return undefined;
    // Al abrir, el foco va a la primera opción para poder elegir con teclado.
    rootRef.current?.querySelector('[role="menuitem"]')?.focus();
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Flechas arriba/abajo para moverse por el menú
  const onMenuKey = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...rootRef.current.querySelectorAll('[role="menuitem"]')];
    const i = items.indexOf(document.activeElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  const choose = (type) => {
    setOpen(false);
    onAdd(type);
  };

  return (
    <div className={`abm ${className}`} ref={rootRef}>
      <button
        ref={btnRef}
        type="button"
        className="abm__btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(o => !o)}
        title={targetName ? `Se añadirá debajo de ${targetName}` : 'Se añadirá al final'}
      >
        <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
        Añadir bloque debajo
      </button>
      {/* Dónde caerá el bloque: solo para lectores de pantalla y al pasar el
          ratón (title), para no ocupar sitio. */}
      <span className="sr-only">
        {targetName ? `Se añadirá debajo de ${targetName}` : 'Se añadirá al final'}
      </span>
      {open && (
        <div id={menuId} className="abm__menu" role="menu" aria-label="Tipo de bloque" onKeyDown={onMenuKey}>
          {BLOCK_TYPES.map(t => (
            <button
              key={t.id}
              type="button"
              role="menuitem"
              className="abm__item"
              onClick={() => choose(t)}
            >
              <span className="abm__swatch" style={{ background: t.tone.bar }} aria-hidden="true" />
              <span className="abm__text">
                <span className="abm__label">{t.label}</span>
                <span className="abm__desc">{t.description}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
