import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Tag, User, X } from 'lucide-react';
import { workoutTagChips } from '../../utils/workoutTags';

/* Etiquetas de la sesión: un desplegable por grupo (el grupo entero y sus
   subgrupos) y uno de "Clientes" con buscador. Debajo, las etiquetas
   elegidas como chips con su ✕ para quitarlas.
   value = { groupIds, subgroupIds, clientIds }. */
export default function TagSelector({ groups, subgroups, clients, value, onChange }) {
  const [openId, setOpenId] = useState(null);
  const [clientSearch, setClientSearch] = useState('');
  const rootRef = useRef(null);

  // Cerrar al hacer clic fuera o con Escape (devolviendo el foco al botón).
  useEffect(() => {
    if (!openId) return undefined;
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpenId(null); };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        const btn = rootRef.current?.querySelector(`[data-tag-btn="${openId}"]`);
        setOpenId(null);
        btn?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openId]);

  const has = (field, id) => (value[field] || []).includes(String(id));
  const toggle = (field, id) => {
    const list = value[field] || [];
    const sid = String(id);
    onChange({ ...value, [field]: list.includes(sid) ? list.filter(x => x !== sid) : [...list, sid] });
  };

  const groupIdSet = new Set(groups.map(g => String(g.id)));
  const orphanSubgroups = subgroups.filter(s => !groupIdSet.has(String(s.categoryId)));

  const dropdowns = [
    ...groups.map(g => {
      const subs = subgroups.filter(s => String(s.categoryId) === String(g.id));
      const count = (has('groupIds', g.id) ? 1 : 0) + subs.filter(s => has('subgroupIds', s.id)).length;
      return { id: `g-${g.id}`, label: g.name, count, kind: 'group', group: g, subs };
    }),
    ...(orphanSubgroups.length > 0
      ? [{ id: 'orphans', label: 'Otros subgrupos', count: orphanSubgroups.filter(s => has('subgroupIds', s.id)).length, kind: 'orphans', subs: orphanSubgroups }]
      : []),
    { id: 'clients', label: 'Clientes', count: (value.clientIds || []).length, kind: 'clients' },
  ];

  const query = clientSearch.trim().toLowerCase();
  const visibleClients = useMemo(() => (clients || [])
    .filter(c => !query || `${c.firstName} ${c.lastName}`.toLowerCase().includes(query))
    .sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`, 'es')),
  [clients, query]);

  const chips = workoutTagChips(value, groups, subgroups, clients, { hideCoveredGroups: false });
  const removeChip = (chip) => {
    const [kind, id] = [chip.key.slice(0, 1), chip.key.slice(2)];
    const field = kind === 'g' ? 'groupIds' : kind === 's' ? 'subgroupIds' : 'clientIds';
    onChange({ ...value, [field]: (value[field] || []).filter(x => x !== id) });
  };

  const check = (field, id, label, extraClass = '') => (
    <label key={`${field}-${id}`} className={`tsel__option ${extraClass}`}>
      <input type="checkbox" checked={has(field, id)} onChange={() => toggle(field, id)} />
      <span>{label}</span>
    </label>
  );

  return (
    <div className="tsel" ref={rootRef}>
      <div className="tsel__head" title="Para ordenar la lista de sesiones. No asigna la sesión a nadie.">
        <Tag size={15} strokeWidth={2} aria-hidden="true" />
        <span className="tsel__title" id="tsel-title">Etiquetas</span>
        <span className="sr-only">Para ordenar la lista de sesiones. No asigna la sesión a nadie.</span>
      </div>

      <div className="tsel__buttons" role="group" aria-labelledby="tsel-title">
        {dropdowns.map(d => {
          const isOpen = openId === d.id;
          const panelId = `tsel-panel-${d.id}`;
          return (
            <div key={d.id} className="tsel__dd">
              <button
                type="button"
                data-tag-btn={d.id}
                className={`tsel__btn ${d.count > 0 ? 'tsel__btn--on' : ''}`}
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenId(isOpen ? null : d.id)}
              >
                {d.kind === 'clients' && <User size={14} strokeWidth={2} aria-hidden="true" />}
                <span className="tsel__btn-label">{d.label}</span>
                {d.count > 0 && <span className="tsel__badge" aria-label={`${d.count} elegidas`}>{d.count}</span>}
                <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
              </button>
              {isOpen && (
                <div id={panelId} className="tsel__panel" role="group" aria-label={d.label}>
                  {d.kind === 'group' && (
                    <>
                      {check('groupIds', d.group.id, `Todo ${d.group.name}`, 'tsel__option--group')}
                      {d.subs.length === 0
                        ? <p className="tsel__empty">Este grupo no tiene subgrupos.</p>
                        : d.subs.map(s => check('subgroupIds', s.id, s.name, 'tsel__option--sub'))}
                    </>
                  )}
                  {d.kind === 'orphans' && d.subs.map(s => check('subgroupIds', s.id, s.name))}
                  {d.kind === 'clients' && (
                    <>
                      <input
                        type="search"
                        className="tsel__search"
                        placeholder="Buscar cliente…"
                        value={clientSearch}
                        onChange={e => setClientSearch(e.target.value)}
                        aria-label="Buscar cliente"
                        autoFocus
                      />
                      <div className="tsel__scroll">
                        {visibleClients.length === 0
                          ? <p className="tsel__empty">No hay clientes que coincidan.</p>
                          : visibleClients.map(c => check('clientIds', c.id, `${c.firstName} ${c.lastName}`))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {groups.length === 0 && subgroups.length === 0 && (
          <span className="tsel__help">Aún no hay grupos: créalos en Ajustes → Catálogos.</span>
        )}
      </div>

      {chips.length > 0 && (
        <ul className="tsel__chips" aria-label="Etiquetas elegidas">
          {chips.map(c => (
            <li key={c.key} className={`gp__chip ${c.kind === 'client' ? 'gp__chip--client' : ''}`} title={c.title}>
              {c.kind === 'client' && <User size={11} strokeWidth={2} aria-hidden="true" />}
              {c.name}
              <button type="button" className="tsel__chip-x" onClick={() => removeChip(c)} aria-label={`Quitar ${c.title}`}>
                <X size={11} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
