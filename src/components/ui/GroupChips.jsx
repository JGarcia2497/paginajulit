import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search } from 'lucide-react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import './GroupChips.css';

const MARGIN = 8;
const MENU_W = 250;
const MENU_H = 260;
const SEARCH_FROM = 9; // con más de 8 opciones, buscador
const GAP = 6;

const normalize = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/* Menú de un chip: se pinta en <body>, por encima de la lista, con alto máximo
   y scroll propio que no mueve la página de detrás. */
function ChipMenu({ anchor, title, items, value, onChoose, onClose }) {
  const ref = useRef(null);
  const listRef = useRef(null);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState({ left: -9999, top: 0 });
  const q = normalize(query);
  const shown = items.filter(it => !q || normalize(it.label).includes(q) || normalize(it.group).includes(q));

  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const width = Math.min(MENU_W, window.innerWidth - MARGIN * 2);
      setPos({
        width,
        left: Math.max(MARGIN, Math.min(r.left, window.innerWidth - width - MARGIN)),
        top: r.bottom + 4,
        maxHeight: Math.max(120, Math.min(MENU_H, window.innerHeight - r.bottom - 4 - MARGIN)),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [anchor]);

  // Al abrir, el foco va al buscador o a la opción elegida.
  useEffect(() => {
    const el = ref.current;
    (el.querySelector('input') || el.querySelector('[aria-current="true"]') || el.querySelector('.gch__opt'))?.focus({ preventScroll: true });
    el.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, []);

  useEffect(() => {
    const onDown = (e) => { if (!ref.current?.contains(e.target) && !anchor.contains(e.target)) onClose(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('touchstart', onDown); };
  }, [anchor, onClose]);

  // La rueda sobre el menú nunca mueve la página: en los bordes se queda quieta.
  useEffect(() => {
    const el = ref.current;
    const onWheel = (e) => {
      const list = listRef.current;
      const can = list.contains(e.target) && list.scrollHeight > list.clientHeight
        && (e.deltaY < 0 ? list.scrollTop > 0 : list.scrollTop + list.clientHeight < list.scrollHeight - 1);
      if (!can) e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onKey = (e) => {
    const opts = [...ref.current.querySelectorAll('.gch__opt')];
    const i = opts.indexOf(document.activeElement);
    const go = (n) => { e.preventDefault(); opts[n]?.focus(); };
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(true); }
    else if (e.key === 'Tab') onClose(true);
    else if (e.key === 'ArrowDown') go(Math.min(i + 1, opts.length - 1));
    else if (e.key === 'ArrowUp') { if (i > 0) go(i - 1); else { e.preventDefault(); ref.current.querySelector('input')?.focus(); } }
    else if (e.key === 'Home' && i >= 0) go(0);
    else if (e.key === 'End' && i >= 0) go(opts.length - 1);
    else if (e.key === 'Enter' && i < 0 && shown[0]) { e.preventDefault(); onChoose(shown[0].key); }
  };

  return createPortal(
    <div ref={ref} className="gch__menu" role="dialog" aria-label={title} style={pos} onKeyDown={onKey}>
      {items.length >= SEARCH_FROM ? (
        <div className="gch__search">
          <Search size={14} strokeWidth={2.25} aria-hidden="true" />
          <input type="text" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar…" aria-label={`Buscar en ${title}`} />
        </div>
      ) : <p className="gch__menu-title">{title}</p>}
      <ul className="gch__list" ref={listRef}>
        {shown.map(it => (
          <li key={it.key}>
            <button type="button" className={`gch__opt ${it.sub ? 'gch__opt--sub' : ''} ${it.key === value ? 'gch__opt--on' : ''}`}
              aria-current={it.key === value ? 'true' : undefined} title={it.label} onClick={() => onChoose(it.key)}>
              <span>{it.label}</span><span className="gch__n">{it.count}</span>
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="gch__none">Sin resultados</li>}
      </ul>
    </div>,
    document.body
  );
}

const childItems = (sec) => [
  ...(sec.key ? [{ key: sec.key, label: sec.clients ? 'Todos' : 'Todo el equipo', count: sec.count }] : []),
  ...sec.children,
];

/* Filtro por grupo en UNA fila de chips con contador (fase 16-17 · parte 3).
   `sections` es lo que da buildFolderSections(); las claves son 'all' | 'none'
   | 'g:<id>' | 'c:<id>'. Un grupo con subgrupos abre un menú; los que no caben
   van a "Más". En el móvil la fila se desplaza de lado y salen todos. */
export default function GroupChips({ sections, value, onChange, ariaLabel = 'Filtrar por grupo' }) {
  const rowRef = useRef(null);
  const ghostRef = useRef(null);
  const mobile = useMediaQuery('(max-width: 768px)');
  const [fit, setFit] = useState(Infinity);
  const [open, setOpen] = useState(null); // { id, anchor }
  const close = useCallback((refocus) => setOpen(o => { if (refocus) o?.anchor.focus(); return null; }), []);
  const choose = (key) => { onChange(key); close(true); };

  const isFixed = (s) => s.key === 'all' || s.key === 'none' || s.clients;
  const groups = sections.filter(s => !isFixed(s));
  const hidden = mobile ? [] : groups.slice(fit);

  const activeChild = (sec) => sec.children?.find(c => c.key === value);
  const view = (sec) => {
    const child = activeChild(sec);
    return { on: sec.key === value || !!child, label: child ? `${sec.label} › ${child.label}` : sec.label, count: child ? child.count : sec.count };
  };

  // Cuántos grupos caben: se miden en una fila invisible con los mismos chips.
  useLayoutEffect(() => {
    const row = rowRef.current;
    const ghost = ghostRef.current;
    if (!row || !ghost) return undefined;
    const measure = () => {
      const w = (sel) => [...ghost.querySelectorAll(sel)].map(e => e.offsetWidth + GAP);
      const fixed = w('[data-g="fixed"]').reduce((a, b) => a + b, 0);
      const more = w('[data-g="more"]')[0] || 0;
      const widths = w('[data-g="group"]');
      const room = row.clientWidth + GAP - fixed;
      if (widths.reduce((a, b) => a + b, 0) <= room) { setFit(Infinity); return; }
      let used = more;
      let n = 0;
      while (n < widths.length && used + widths[n] <= room) { used += widths[n]; n += 1; }
      setFit(n);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(row);
    ro.observe(ghost);
    return () => ro.disconnect();
  }, [sections, value, mobile]);

  // En el móvil, el chip elegido queda a la vista.
  useEffect(() => {
    if (mobile) rowRef.current?.querySelector('.gch__chip--on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [mobile, value]);

  const chip = (sec, ghost) => {
    const v = view(sec);
    const id = sec.id || sec.key;
    const menu = !!sec.children;
    return (
      <button key={id} type="button" className={`gch__chip ${v.on ? 'gch__chip--on' : ''}`} title={v.label}
        {...(ghost ? { tabIndex: -1, 'data-g': isFixed(sec) ? 'fixed' : 'group' } : {
          'aria-pressed': v.on,
          ...(menu ? { 'aria-haspopup': 'dialog', 'aria-expanded': open?.id === id } : {}),
          onClick: (e) => { if (!menu) { setOpen(null); onChange(sec.key); } else if (open?.id === id) close(false); else setOpen({ id, anchor: e.currentTarget }); },
        })}>
        <span className="gch__label">{v.label}</span><span className="gch__n">{v.count}</span>
        {menu && <ChevronDown size={13} strokeWidth={2.25} aria-hidden="true" className={open?.id === id ? 'gch__up' : ''} />}
      </button>
    );
  };

  const hiddenOn = hidden.map(s => ({ s, v: view(s) })).find(x => x.v.on);
  const moreChip = (ghost) => (
    <button key="more" type="button" className={`gch__chip ${hiddenOn ? 'gch__chip--on' : ''}`} title={hiddenOn?.v.label}
      {...(ghost ? { tabIndex: -1, 'data-g': 'more' } : {
        'aria-haspopup': 'dialog', 'aria-expanded': open?.id === 'more',
        onClick: (e) => (open?.id === 'more' ? close(false) : setOpen({ id: 'more', anchor: e.currentTarget })),
      })}>
      <span className="gch__label">{hiddenOn ? hiddenOn.v.label : 'Más'}</span>{hiddenOn && <span className="gch__n">{hiddenOn.v.count}</span>}
      <ChevronDown size={13} strokeWidth={2.25} aria-hidden="true" className={open?.id === 'more' ? 'gch__up' : ''} />
    </button>
  );

  const openSec = open && open.id !== 'more' ? sections.find(s => (s.id || s.key) === open.id) : null;
  const items = open?.id === 'more'
    ? hidden.flatMap(s => [{ key: s.key, label: s.label, count: s.count }, ...(s.children || []).map(c => ({ ...c, sub: true, group: s.label }))])
    : openSec ? childItems(openSec) : [];

  const all = sections.filter(s => s.key === 'all');
  const tail = sections.filter(s => s.clients || s.key === 'none');
  return (
    <div className="gch" role="group" aria-label={ariaLabel} ref={rowRef}>
      <div className="gch__row">
        {all.map(s => chip(s))}
        {(mobile ? groups : groups.slice(0, fit)).map(s => chip(s))}
        {hidden.length > 0 && moreChip()}
        {tail.map(s => chip(s))}
      </div>
      {!mobile && (
        <div className="gch__row gch__ghost" aria-hidden="true" ref={ghostRef}>
          {sections.map(s => chip(s, true))}{moreChip(true)}
        </div>
      )}
      {open && items.length > 0 && (
        <ChipMenu key={open.id} anchor={open.anchor} title={openSec?.label || 'Más grupos'} items={items} value={value} onChoose={choose} onClose={close} />
      )}
    </div>
  );
}
