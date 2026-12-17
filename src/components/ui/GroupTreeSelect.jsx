import { useState, useRef, useEffect, useLayoutEffect, useMemo, useId } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight, Search, X, Check } from 'lucide-react';
import './FilterSelect.css';
import './GroupTreeSelect.css';

/* Desplegable de grupos con sus subgrupos en árbol plegable.
   - Buscador arriba: filtra y despliega solo lo que coincide.
   - Una flecha por grupo para plegar/desplegar; a la derecha, el número de
     clientes (si se pasa `counts`).
   - single (filtro): se elige uno y se cierra. Elegir un grupo incluye a sus
     subgrupos (lo resuelve quien filtra, con clientInGroup).
   - multiple (formularios): casillas; se pueden marcar varios.
   - value: lista de ids (grupos y subgrupos mezclados).
   - extra: opciones sueltas al final, p. ej. [{ value: 'none', label: 'Sin grupo' }]. */

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export default function GroupTreeSelect({
  groups, subgroups, value = [], onChange, counts = null, extra = [],
  multiple = false, placeholder = 'Grupo', ariaLabel, className = '', field = false,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [pos, setPos] = useState(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  const search = useRef(null);
  const uid = useId();

  const subsOf = useMemo(() => {
    const m = new Map();
    subgroups.forEach(s => { const k = String(s.categoryId); if (!m.has(k)) m.set(k, []); m.get(k).push(s); });
    return m;
  }, [subgroups]);
  const groupIds = new Set(groups.map(g => String(g.id)));
  const orphans = subgroups.filter(s => !groupIds.has(String(s.categoryId)));

  const q = norm(query);
  const tree = useMemo(() => groups.map(g => {
    const subs = subsOf.get(String(g.id)) || [];
    if (!q) return { g, subs, forced: false };
    if (norm(g.name).includes(q)) return { g, subs, forced: false };
    const hit = subs.filter(s => norm(s.name).includes(q));
    return hit.length ? { g, subs: hit, forced: true } : null;
  }).filter(Boolean), [groups, subsOf, q]);
  const visibleOrphans = orphans.filter(s => !q || norm(s.name).includes(q));
  const visibleExtra = extra.filter(e => !q || norm(e.label).includes(q));

  const nameOf = (id) => [...groups, ...subgroups, ...extra.map(e => ({ id: e.value, name: e.label }))].find(x => String(x.id) === String(id))?.name;
  const selected = value.map(nameOf).filter(Boolean);
  const label = selected.length === 0 ? null : selected.length === 1 ? selected[0] : `${selected[0]} +${selected.length - 1}`;

  const place = () => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    const width = Math.max(r.width, 280);
    const left = Math.max(8, Math.min(r.left, vw - width - 8));
    const spaceBelow = vh - r.bottom - 12;
    setPos({ left, width, top: r.bottom + 4, maxHeight: Math.max(220, Math.min(380, spaceBelow)) });
  };
  const openMenu = () => { setQuery(''); place(); setOpen(true); };
  const close = () => { setOpen(false); trigger.current?.focus(); };

  useLayoutEffect(() => { if (open) search.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!menu.current?.contains(e.target) && !trigger.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const reflow = () => place();
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key, true);
    window.addEventListener('resize', reflow);
    window.addEventListener('scroll', reflow, true);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', reflow);
      window.removeEventListener('scroll', reflow, true);
    };
  }, [open]);

  const has = (id) => value.map(String).includes(String(id));
  const pick = (id) => {
    if (multiple) onChange(has(id) ? value.filter(v => String(v) !== String(id)) : [...value, String(id)]);
    else { onChange(has(id) ? [] : [String(id)]); setOpen(false); trigger.current?.focus(); }
  };
  const toggle = (id) => setCollapsed(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const count = (id) => (counts ? counts[String(id)] : undefined);

  const row = (id, name, { depth = 0, arrow = null } = {}) => (
    <li key={id} role="treeitem" aria-selected={has(id)} className="gts__row" style={{ paddingLeft: 6 + depth * 18 }}>
      {arrow || <span className="gts__arrow-gap" />}
      <button type="button" className={`gts__pick ${has(id) ? 'gts__pick--on' : ''}`} onClick={() => pick(id)}>
        {multiple && <span className={`gts__box ${has(id) ? 'gts__box--on' : ''}`} aria-hidden="true">{has(id) && <Check size={11} strokeWidth={3} />}</span>}
        <span className="gts__name">{name}</span>
        {count(id) !== undefined && <span className="gts__count">{count(id)}</span>}
      </button>
    </li>
  );

  return (
    <div className={`fsel ${field ? 'fsel--field' : ''} ${label ? 'fsel--has-value' : ''} ${className}`}>
      <button ref={trigger} type="button" className="fsel__trigger" aria-haspopup="tree" aria-expanded={open} aria-label={ariaLabel} onClick={() => (open ? close() : openMenu())}>
        {label ? <span className="fsel__value">{label}</span> : <span className="fsel__placeholder">{placeholder}</span>}
      </button>
      {label && !multiple && (
        <button type="button" className="fsel__clear" aria-label="Quitar el filtro" onClick={() => onChange([])}><X size={12} strokeWidth={2.5} aria-hidden="true" /></button>
      )}
      {!(label && !multiple) && <ChevronDown className="fsel__chevron" size={16} strokeWidth={2.25} aria-hidden="true" />}
      {open && pos && createPortal(
        <div ref={menu} className="fsel__menu gts" style={{ left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxHeight }}>
          <div className="fsel__search">
            <Search size={15} strokeWidth={2.25} aria-hidden="true" />
            <input ref={search} type="text" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar grupo…" aria-label="Buscar grupo" />
          </div>
          <ul className="gts__list" role="tree" aria-label={ariaLabel} id={`${uid}-tree`}>
            {tree.map(({ g, subs, forced }) => {
              const id = String(g.id);
              const isOpen = forced || (q ? true : !collapsed.has(id));
              return (
                <li key={id} role="none" className="gts__group">
                  <ul role="group" className="gts__plain">
                    {row(id, g.name, {
                      arrow: subs.length > 0 ? (
                        <button type="button" className="gts__arrow" aria-label={`${isOpen ? 'Plegar' : 'Desplegar'} ${g.name}`} aria-expanded={isOpen} onClick={() => toggle(id)}>
                          {isOpen ? <ChevronDown size={14} strokeWidth={2.25} /> : <ChevronRight size={14} strokeWidth={2.25} />}
                        </button>
                      ) : null,
                    })}
                    {isOpen && subs.map(s => row(String(s.id), s.name, { depth: 1 }))}
                  </ul>
                </li>
              );
            })}
            {visibleOrphans.map(s => row(String(s.id), s.name))}
            {visibleExtra.map(e => row(e.value, e.label))}
            {tree.length === 0 && visibleOrphans.length === 0 && visibleExtra.length === 0 && <li className="gts__empty">Nada coincide.</li>}
          </ul>
        </div>, document.body)}
    </div>
  );
}
