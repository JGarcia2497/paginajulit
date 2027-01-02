import { useState, useRef, useEffect, useLayoutEffect, useMemo, useId } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X } from 'lucide-react';
import CategoryMark from './CategoryMark';
import './FilterSelect.css';

/* ─── Desplegable de filtro con buscador (combobox) ──────────────
   Sustituye al <select> nativo en los filtros de Categoría y Subcategoría.

   - Botón: el texto de "placeholder" en gris si no hay nada elegido; si lo
     hay, el nombre elegido y una ✕ pequeña para quitar el filtro.
   - Menú: buscador arriba (se enfoca al abrir y filtra sin distinguir
     mayúsculas ni tildes) y la lista con scroll. Flechas para moverse, Intro
     elige, Escape o clic fuera cierra.
   - options: [{ value, label, group? }]; groups (opcional): [{ id, label,
     color }] para agrupar las opciones bajo cabeceras que no se pueden elegir.
     Cada opción puede llevar `search` (texto extra por el que también se
     encuentra, p. ej. sus etiquetas).
   - renderOption(option) / renderValue(option): contenido propio de cada
     opción de la lista y del botón (p. ej. iniciales en círculo, etiquetas
     en pequeño). Sin ellas se pinta `label`.
   - clearable (por defecto sí): la ✕ para quitar lo elegido. En un
     formulario donde siempre hay que elegir algo, clearable={false}.
   - shield: el clic que cierra el menú no llega a lo que hay debajo (listas
     donde pulsar una fila la marca).
   - listHeight: alto máximo de la lista (por defecto 280 px).

   El menú se pinta en <body> con posición fija, para que no lo recorte un
   panel con scroll (como el del constructor) y no se salga de la pantalla. */

const MENU_MAX_WIDTH = 320;
const MENU_MAX_HEIGHT = 340; // buscador + lista de ~280 px
const MARGIN = 8;

function normalize(str) {
  return (str || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export default function FilterSelect({
  value = null,
  onChange,
  options = [],
  groups = null,
  placeholder,
  searchPlaceholder = 'Buscar…',
  ariaLabel,
  size = 'md',
  className = '',
  disabled = false,
  renderOption = null,
  renderValue = null,
  clearable = true,
  listHeight = 280,
  shield = false,
  id,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState(null);
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchRef = useRef(null);
  const listRef = useRef(null);
  const lastQuery = useRef('');
  const uid = useId();
  const listId = `${uid}-list`;

  const selected = options.find(o => String(o.value) === String(value)) || null;

  // Lista visible: filas de cabecera (no elegibles) y de opción.
  const { rows, selectable } = useMemo(() => {
    const q = normalize(query);
    const matches = (o, groupLabel) => !q || normalize(o.label).includes(q) || normalize(o.search).includes(q) || normalize(groupLabel).includes(q);
    const out = [];
    const sel = [];
    const push = (o) => { out.push({ type: 'option', option: o, index: sel.length }); sel.push(o); };
    if (groups && groups.length) {
      for (const g of groups) {
        const opts = options.filter(o => String(o.group) === String(g.id) && matches(o, g.label));
        if (opts.length === 0) continue;
        out.push({ type: 'group', group: g });
        opts.forEach(push);
      }
      // Opciones sin grupo conocido, al final.
      const known = new Set(groups.map(g => String(g.id)));
      options.filter(o => !known.has(String(o.group)) && matches(o, '')).forEach(push);
    } else {
      options.filter(o => matches(o, '')).forEach(push);
    }
    return { rows: out, selectable: sel };
  }, [options, groups, query]);

  const place = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Al menos el ancho del botón; si el botón es estrecho, hasta ~320 px.
    const width = Math.min(Math.max(r.width, Math.min(MENU_MAX_WIDTH, 260)), vw - MARGIN * 2);
    let left = Math.min(r.left, vw - width - MARGIN);
    left = Math.max(MARGIN, left);
    const spaceBelow = vh - r.bottom - MARGIN;
    const spaceAbove = r.top - MARGIN;
    const above = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.min(listHeight + (MENU_MAX_HEIGHT - 280), (above ? spaceAbove : spaceBelow) - 4);
    setPos({
      left,
      width,
      maxHeight,
      ...(above ? { bottom: vh - r.top + 4 } : { top: r.bottom + 4 }),
    });
  };

  const openMenu = () => {
    if (disabled) return;
    setQuery('');
    lastQuery.current = '';
    place();
    setOpen(true);
  };

  const close = (focusTrigger = true) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  };

  const choose = (o) => {
    onChange?.(o.value);
    close();
  };

  // Al abrir: enfocar el buscador y colocar la opción elegida a la vista.
  useLayoutEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const i = selected ? selectable.findIndex(o => o === selected) : -1;
    setActive(i >= 0 ? i : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Al escribir, la primera coincidencia queda marcada.
  useEffect(() => {
    if (open && query !== lastQuery.current) setActive(0);
    lastQuery.current = query;
  }, [query, open]);

  // Mantener visible la opción activa.
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector(`[data-index="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  // Clic fuera, scroll o cambio de tamaño.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      close(false);
    };
    const onScroll = (e) => {
      if (menuRef.current?.contains(e.target)) return;
      place();
    };
    if (!shield) {
      document.addEventListener('mousedown', onDown);
      document.addEventListener('touchstart', onDown);
    }
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const onSearchKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(a => Math.min(a + 1, selectable.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(a => Math.max(a - 1, 0));
    } else if (e.key === 'Home') {
      e.preventDefault(); setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault(); setActive(selectable.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectable[active]) choose(selectable[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // que no cierre también la ventana de debajo
      close();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  const onTriggerKey = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      openMenu();
    }
  };

  const activeId = selectable[active] ? `${uid}-opt-${active}` : undefined;

  return (
    <div ref={wrapRef} className={`fsel fsel--${size} ${selected ? 'fsel--has-value' : ''} ${selected && clearable ? 'fsel--clearable' : ''} ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className="fsel__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={selected ? `${ariaLabel}: ${selected.label}` : ariaLabel}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onTriggerKey}
        disabled={disabled}
        title={selected ? selected.label : undefined}
      >
        <span className={selected ? 'fsel__value' : 'fsel__placeholder'}>
          {selected ? (renderValue ? renderValue(selected) : selected.label) : placeholder}
        </span>
        {!(selected && clearable) && <ChevronDown className="fsel__chevron" size={size === 'sm' ? 14 : 15} strokeWidth={2.25} aria-hidden="true" />}
      </button>
      {selected && clearable && (
        <button
          type="button"
          className="fsel__clear"
          onClick={() => { onChange?.(null); triggerRef.current?.focus(); }}
          aria-label={`Quitar filtro de ${(placeholder || ariaLabel || '').toLowerCase()}`}
          title="Quitar filtro"
        >
          <X size={size === 'sm' ? 12 : 13} strokeWidth={2.5} aria-hidden="true" />
        </button>
      )}

      {open && pos && shield && createPortal(<div className="fsel__shield" aria-hidden="true" onClick={() => close(false)} />, document.body)}
      {open && pos && createPortal(
        <div
          ref={menuRef}
          className="fsel__menu"
          style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
        >
          <div className="fsel__search">
            <Search size={15} strokeWidth={2.25} aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={activeId}
              aria-autocomplete="list"
              aria-label={`Buscar ${(placeholder || ariaLabel || '').toLowerCase()}`}
              placeholder={searchPlaceholder}
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
            />
          </div>
          <ul ref={listRef} id={listId} className="fsel__list" style={{ maxHeight: listHeight }} role="listbox" aria-label={ariaLabel || placeholder}>
            {selectable.length === 0 && (
              <li className="fsel__empty" role="presentation">Sin resultados</li>
            )}
            {rows.map((row) => row.type === 'group' ? (
              <li key={`g-${row.group.id}`} className="fsel__group" role="presentation">
                <CategoryMark color={row.group.color}>{row.group.label}</CategoryMark>
              </li>
            ) : (
              <li
                key={`o-${row.option.value}`}
                id={`${uid}-opt-${row.index}`}
                data-index={row.index}
                role="option"
                aria-selected={row.option === selected}
                className={[
                  'fsel__option',
                  row.option.group != null && groups ? 'fsel__option--grouped' : '',
                  row.option === selected ? 'fsel__option--selected' : '',
                  row.index === active ? 'fsel__option--active' : '',
                  renderOption ? 'fsel__option--rich' : '',
                ].join(' ')}
                onMouseDown={e => e.preventDefault() /* no quitar el foco al buscador */}
                onMouseEnter={() => setActive(row.index)}
                onClick={() => choose(row.option)}
              >
                {renderOption ? renderOption(row.option) : <span className="fsel__option-label">{row.option.label}</span>}
              </li>
            ))}
          </ul>
        </div>,
        document.body
      )}
    </div>
  );
}
