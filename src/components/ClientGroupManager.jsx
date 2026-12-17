import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { DndContext, DragOverlay, useDraggable, useDroppable, useSensor, useSensors, KeyboardSensor, pointerWithin } from '@dnd-kit/core';
import { ChevronDown, ChevronRight, Pencil, Trash2, Plus, X, Check, GripVertical } from 'lucide-react';
import { storage, KEYS } from '../services/storage';
import { toast } from '../utils/toast';
import { overlayCloseProps } from '../utils/overlayClose';
import { sortByName } from '../utils/exerciseCatalog';
import { clientInGroup } from '../utils/clientGroups';
import { FieldSafeMouseSensor, FieldSafeTouchSensor, MOUSE_OPTIONS, TOUCH_OPTIONS } from './builder/dnd';
import './assign/WorkoutAssignmentModal.css';
import './ClientGroupManager.css';

/* Organizar grupos: árbol de grupos y subgrupos con su número de clientes.
   Crear, renombrar, borrar (con confirmación) y mover un subgrupo a otro grupo
   arrastrándolo. Usa los mismos datos (grupos y subgrupos) que antes gestionaba
   Ajustes → Catálogos → Grupos, y se usa en las dos sitios: ventana en
   Clientes (inline = false) y dentro de Ajustes (inline). */

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function NameForm({ initial = '', placeholder, onSubmit, onCancel }) {
  const [value, setValue] = useState(initial);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const submit = async (e) => {
    e.preventDefault();
    const name = value.trim();
    if (!name) return;
    const ok = await onSubmit(name);
    if (ok !== false) setValue('');
  };
  return (
    <form className="cgm__form" onSubmit={submit}>
      <input ref={ref} className="cgm__input" value={value} placeholder={placeholder} aria-label={placeholder} onChange={e => setValue(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } }} />
      <button type="submit" className="cgm__icon cgm__icon--ok" aria-label="Guardar" disabled={!value.trim()}><Check size={15} strokeWidth={2.5} /></button>
      <button type="button" className="cgm__icon" aria-label="Cancelar" onClick={onCancel}><X size={15} strokeWidth={2.25} /></button>
    </form>
  );
}

function SubRow({ sub, count, editing, onEdit, onRename, onCancel, onDelete }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `sub:${sub.id}`, data: { type: 'sub', sub } });
  return (
    <li ref={setNodeRef} className={`cgm__sub ${isDragging ? 'cgm__sub--drag' : ''}`}>
      <button type="button" className="cgm__grip" aria-label={`Mover ${sub.name} a otro grupo`} {...attributes} {...listeners}><GripVertical size={14} /></button>
      {editing ? <NameForm initial={sub.name} placeholder="Nombre del subgrupo" onSubmit={onRename} onCancel={onCancel} /> : (
        <>
          <span className="cgm__name">{sub.name}</span>
          <span className="cgm__count" title="Clientes">{count}</span>
          <button type="button" className="cgm__icon" aria-label={`Renombrar ${sub.name}`} onClick={onEdit}><Pencil size={14} /></button>
          <button type="button" className="cgm__icon cgm__icon--danger" aria-label={`Borrar ${sub.name}`} onClick={onDelete}><Trash2 size={14} /></button>
        </>
      )}
    </li>
  );
}

function GroupBlock({ group, count, open, onToggle, children, editing, onEdit, onRename, onCancel, onDelete, onAddSub, hasSubs }) {
  const { setNodeRef, isOver } = useDroppable({ id: `group:${group.id}`, data: { type: 'group', group } });
  return (
    <li ref={setNodeRef} className={`cgm__group ${isOver ? 'cgm__group--over' : ''}`}>
      <div className="cgm__group-head">
        <button type="button" className="cgm__arrow" onClick={onToggle} aria-expanded={open} aria-label={`${open ? 'Plegar' : 'Desplegar'} ${group.name}`} disabled={!hasSubs}>
          {hasSubs ? (open ? <ChevronDown size={16} /> : <ChevronRight size={16} />) : null}
        </button>
        {editing ? <NameForm initial={group.name} placeholder="Nombre del grupo" onSubmit={onRename} onCancel={onCancel} /> : (
          <>
            <span className="cgm__name cgm__name--group">{group.name}</span>
            <span className="cgm__count" title="Clientes">{count}</span>
            <button type="button" className="cgm__icon" aria-label={`Añadir un subgrupo a ${group.name}`} title="Añadir subgrupo" onClick={onAddSub}><Plus size={15} /></button>
            <button type="button" className="cgm__icon" aria-label={`Renombrar ${group.name}`} onClick={onEdit}><Pencil size={14} /></button>
            <button type="button" className="cgm__icon cgm__icon--danger" aria-label={`Borrar ${group.name}`} onClick={onDelete}><Trash2 size={14} /></button>
          </>
        )}
      </div>
      {children}
    </li>
  );
}

export default function ClientGroupManager({ inline = false, onClose, onChanged }) {
  const [groups, setGroups] = useState([]);
  const [subgroups, setSubgroups] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [editing, setEditing] = useState(null); // { type: 'group'|'sub'|'newGroup'|'newSub', id }
  const [dragging, setDragging] = useState(null);

  const load = useCallback(async () => {
    try {
      setError('');
      const [g, s, c] = await Promise.all([storage.getEntities(KEYS.GROUPS), storage.getEntities(KEYS.SUBGROUPS), storage.getClients()]);
      setGroups(sortByName(g)); setSubgroups(sortByName(s)); setClients(c);
    } catch (err) {
      console.error(err);
      setError('No se pudieron cargar los grupos.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (inline) return undefined;
    const key = (e) => { if (e.key === 'Escape' && !editing) onClose?.(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [inline, onClose, editing]);

  const after = async () => { await load(); onChanged?.(); };

  const sensors = useSensors(
    useSensor(FieldSafeMouseSensor, MOUSE_OPTIONS),
    useSensor(FieldSafeTouchSensor, TOUCH_OPTIONS),
    useSensor(KeyboardSensor),
  );

  const subsOf = useMemo(() => {
    const m = new Map();
    subgroups.forEach(s => { const k = String(s.categoryId); if (!m.has(k)) m.set(k, []); m.get(k).push(s); });
    return m;
  }, [subgroups]);
  const countOf = useCallback((id) => clients.filter(c => clientInGroup(c, id, subgroups)).length, [clients, subgroups]);
  const taken = (list, name, exceptId) => list.some(x => norm(x.name) === norm(name) && String(x.id) !== String(exceptId));

  const createGroup = async (name) => {
    if (taken(groups, name)) { toast.error(`Ya existe el grupo "${name}".`); return false; }
    try { await storage.saveEntity(KEYS.GROUPS, { name }); toast.success('Grupo creado'); setEditing(null); await after(); }
    catch (err) { toast.error(err.message || 'No se pudo crear.'); return false; }
  };
  const renameGroup = async (g, name) => {
    if (taken(groups, name, g.id)) { toast.error(`Ya existe el grupo "${name}".`); return false; }
    try { await storage.saveEntity(KEYS.GROUPS, { ...g, name }); setEditing(null); await after(); }
    catch (err) { toast.error(err.message || 'No se pudo renombrar.'); return false; }
  };
  const deleteGroup = async (g) => {
    const subs = subsOf.get(String(g.id)) || [];
    const extra = subs.length ? `\nTambién se borrarán sus ${subs.length} subgrupo${subs.length === 1 ? '' : 's'}.` : '';
    if (!window.confirm(`¿Borrar el grupo "${g.name}"?${extra}\nLos clientes y entrenamientos que lo tengan dejarán de mostrarlo.`)) return;
    try {
      for (const s of subs) await storage.deleteEntity(KEYS.SUBGROUPS, s.id);
      await storage.deleteEntity(KEYS.GROUPS, g.id);
      toast.success('Grupo borrado'); await after();
    } catch (err) { toast.error(err.message || 'No se pudo borrar.'); }
  };
  const createSub = async (g, name) => {
    if (taken(subsOf.get(String(g.id)) || [], name)) { toast.error(`"${g.name}" ya tiene el subgrupo "${name}".`); return false; }
    try { await storage.saveEntity(KEYS.SUBGROUPS, { name, categoryId: String(g.id) }); toast.success('Subgrupo añadido'); await after(); }
    catch (err) { toast.error(err.message || 'No se pudo añadir.'); return false; }
  };
  const renameSub = async (s, name) => {
    if (taken(subsOf.get(String(s.categoryId)) || [], name, s.id)) { toast.error(`Ya existe el subgrupo "${name}".`); return false; }
    try { await storage.saveEntity(KEYS.SUBGROUPS, { ...s, name }); setEditing(null); await after(); }
    catch (err) { toast.error(err.message || 'No se pudo renombrar.'); return false; }
  };
  const deleteSub = async (s) => {
    if (!window.confirm(`¿Borrar el subgrupo "${s.name}"?\nLos clientes y entrenamientos que lo tengan dejarán de mostrarlo.`)) return;
    try { await storage.deleteEntity(KEYS.SUBGROUPS, s.id); toast.success('Subgrupo borrado'); await after(); }
    catch (err) { toast.error(err.message || 'No se pudo borrar.'); }
  };

  const onDragEnd = async ({ active, over }) => {
    setDragging(null);
    const sub = active?.data.current?.sub;
    const group = over?.data.current?.group;
    if (!sub || !group || String(sub.categoryId) === String(group.id)) return;
    if (taken(subsOf.get(String(group.id)) || [], sub.name)) { toast.error(`"${group.name}" ya tiene el subgrupo "${sub.name}".`); return; }
    try {
      await storage.saveEntity(KEYS.SUBGROUPS, { ...sub, categoryId: String(group.id) });
      toast.success(`"${sub.name}" ahora está en "${group.name}"`);
      setCollapsed(prev => { const n = new Set(prev); n.delete(String(group.id)); return n; });
      await after();
    } catch (err) { toast.error(err.message || 'No se pudo mover.'); }
  };

  const toggle = (id) => setCollapsed(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const orphans = subgroups.filter(s => !groups.some(g => String(g.id) === String(s.categoryId)));

  const body = (
    <div className="cgm__body">
      {loading && <p className="cgm__state">Cargando grupos…</p>}
      {error && <p className="cgm__state cgm__state--error">{error} <button type="button" className="cgm__link" onClick={load}>Reintentar</button></p>}
      {!loading && !error && (
        <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={({ active }) => setDragging(active.data.current?.sub || null)} onDragCancel={() => setDragging(null)} onDragEnd={onDragEnd}>
          {editing?.type === 'newGroup' && <div className="cgm__new"><NameForm placeholder="Nombre del grupo" onSubmit={createGroup} onCancel={() => setEditing(null)} /></div>}
          <ul className="cgm__tree" role="tree" aria-label="Grupos">
            {groups.map(g => {
              const id = String(g.id);
              const subs = subsOf.get(id) || [];
              const open = !collapsed.has(id);
              const adding = editing?.type === 'newSub' && editing.id === id;
              return (
                <GroupBlock key={id} group={g} count={countOf(id)} hasSubs={subs.length > 0} open={open} onToggle={() => toggle(id)}
                  editing={editing?.type === 'group' && editing.id === id} onEdit={() => setEditing({ type: 'group', id })}
                  onRename={(name) => renameGroup(g, name)} onCancel={() => setEditing(null)} onDelete={() => deleteGroup(g)}
                  onAddSub={() => { setEditing({ type: 'newSub', id }); setCollapsed(prev => { const n = new Set(prev); n.delete(id); return n; }); }}>
                  {(open || adding) && (subs.length > 0 || adding) && (
                    <ul className="cgm__subs">
                      {subs.map(s => (
                        <SubRow key={s.id} sub={s} count={countOf(s.id)} editing={editing?.type === 'sub' && editing.id === String(s.id)}
                          onEdit={() => setEditing({ type: 'sub', id: String(s.id) })} onRename={(name) => renameSub(s, name)}
                          onCancel={() => setEditing(null)} onDelete={() => deleteSub(s)} />
                      ))}
                      {adding && <li className="cgm__sub"><NameForm placeholder="Nombre del subgrupo" onSubmit={(name) => createSub(g, name)} onCancel={() => setEditing(null)} /></li>}
                    </ul>
                  )}
                </GroupBlock>
              );
            })}
            {orphans.length > 0 && (
              <li className="cgm__group"><div className="cgm__group-head"><span className="cgm__arrow" /><span className="cgm__name cgm__name--group">Sin grupo</span></div>
                <ul className="cgm__subs">{orphans.map(s => (
                  <SubRow key={s.id} sub={s} count={countOf(s.id)} editing={editing?.type === 'sub' && editing.id === String(s.id)}
                    onEdit={() => setEditing({ type: 'sub', id: String(s.id) })} onRename={(name) => renameSub(s, name)}
                    onCancel={() => setEditing(null)} onDelete={() => deleteSub(s)} />
                ))}</ul>
              </li>
            )}
          </ul>
          {groups.length === 0 && editing?.type !== 'newGroup' && <p className="cgm__state">Aún no hay grupos. Crea el primero con "Nuevo grupo".</p>}
          <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' }}>
            {dragging ? <div className="cgm__ghost"><GripVertical size={14} />{dragging.name}</div> : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );

  const newBtn = <button type="button" className="el__btn el__btn--primary cgm__new-btn" onClick={() => setEditing({ type: 'newGroup' })}><Plus size={15} strokeWidth={2.5} aria-hidden="true" />Nuevo grupo</button>;

  if (inline) {
    return <section className="cgm cgm--inline" aria-label="Grupos y subgrupos"><div className="cgm__bar">{newBtn}</div>{body}</section>;
  }
  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="cgm-title" {...overlayCloseProps(() => onClose?.())}>
      <div className="el__modal cgm cgm--modal" onClick={e => e.stopPropagation()}>
        <div className="wa__header">
          <h2 id="cgm-title" className="wa__title">Organizar grupos</h2>
          <button type="button" className="wa__close" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="cgm__bar">{newBtn}</div>
        {body}
        <div className="wa__foot"><button type="button" className="el__btn el__btn--ghost" onClick={onClose}>Cerrar</button></div>
      </div>
    </div>
  );
}
