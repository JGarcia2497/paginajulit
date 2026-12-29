import { useEffect, useRef } from 'react';
import { Copy, FileDown, Pencil, Send, Trash2, User } from 'lucide-react';
import { SessionKindTag } from './ui/SessionKind';
import { sessionKind } from '../utils/blockTypes';
import './SessionTable.css';

/* "28/12"; con el año ("28/12/25") si no es el actual. */
function shortDate(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const two = (n) => String(n).padStart(2, '0');
  const year = d.getFullYear() === new Date().getFullYear() ? '' : `/${two(d.getFullYear() % 100)}`;
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}${year}`;
}

/* Entrenamientos › Sesiones en lista: una sola tabla con filas de 31 px
   separadas por líneas. En el móvil, dos líneas por sesión. */
export default function SessionTable({ workouts, chipsOf, selectedIds, onToggle, onToggleAll, onOpen, onAssign, onEdit, onDuplicate, onPdf, onDelete }) {
  const allRef = useRef(null);
  const picked = workouts.filter(w => selectedIds.includes(w.id)).length;
  const all = workouts.length > 0 && picked === workouts.length;
  useEffect(() => { if (allRef.current) allRef.current.indeterminate = picked > 0 && !all; }, [picked, all]);

  const icon = (Icon, label, w, fn) => (
    <button type="button" className="st__icon" onClick={() => fn(w)} title={label} aria-label={`${label}: ${w.name}`}><Icon size={15} strokeWidth={1.75} aria-hidden="true" /></button>
  );

  return (
    <div className="st__box">
      <table className="st">
        <thead>
          <tr>
            <th className="st__c-check"><input ref={allRef} type="checkbox" checked={all} onChange={onToggleAll} aria-label="Seleccionar todas" title="Seleccionar todas" /></th>
            <th className="st__c-name">Sesión</th>
            <th className="st__c-group">Grupo</th>
            <th className="st__c-desc">Descripción</th>
            <th className="st__c-date">Creada</th>
            <th className="st__c-act"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          {workouts.map(w => {
            const chips = chipsOf(w);
            const on = selectedIds.includes(w.id);
            return (
              <tr key={w.id} className={on ? 'st__row--on' : ''} onClick={() => onOpen(w)}>
                <td className="st__c-check" onClick={e => e.stopPropagation()}><input type="checkbox" checked={on} onChange={() => onToggle(w.id)} aria-label={`Seleccionar ${w.name}`} /></td>
                <td className="st__c-name">
                  <span className="st__name-box">
                    <button type="button" className="st__name" title={w.name} onClick={e => { e.stopPropagation(); onOpen(w); }}>{w.name}</button>
                    <SessionKindTag kind={sessionKind(w.blocks, w.kindOverride)} />
                  </span>
                </td>
                <td className="st__c-group" title={chips.map(c => c.title).join(' · ') || undefined}>
                  {chips.length > 0 && (
                    <span className="st__tags">
                      <span className="st__tag">{chips[0].kind === 'client' && <User size={11} aria-hidden="true" />}<span>{chips[0].name}</span></span>
                      {chips.length > 1 && <span className="st__more">+{chips.length - 1}</span>}
                    </span>
                  )}
                </td>
                <td className="st__c-desc" title={w.description || undefined}>{w.description}</td>
                <td className="st__c-date"><time dateTime={w.createdAt || undefined}>{shortDate(w.createdAt)}</time></td>
                <td className="st__c-act" onClick={e => e.stopPropagation()}>
                  <span className="st__acts">
                    <button type="button" className="st__assign" onClick={() => onAssign(w)} aria-label={`Asignar ${w.name}`}><Send size={13} strokeWidth={2} aria-hidden="true" /> Asignar</button>
                    {icon(Pencil, 'Editar', w, onEdit)}
                    {icon(Copy, 'Duplicar', w, onDuplicate)}
                    {icon(FileDown, 'Descargar PDF', w, onPdf)}
                    {icon(Trash2, 'Borrar', w, onDelete)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
