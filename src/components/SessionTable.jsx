import { useEffect, useRef } from 'react';
import { Copy, FileDown, Pencil, Send, Trash2, User } from 'lucide-react';
import { SessionKindTag } from './ui/SessionKind';
import { sessionKind } from '../utils/blockTypes';
import { formatDate } from '../utils/dateUtils';
import './SessionTable.css';

/* Entrenamientos › Sesiones en lista: una sola tabla con filas de 31 px
   separadas por líneas. En el móvil, dos líneas por sesión. El nombre abre la
   vista previa; el resto de la fila la marca (hooks/useRowSelection.js). */
export default function SessionTable({ workouts, chipsOf, selectedIds, rowProps, checkProps, onToggleAll, onOpen, onAssign, onEdit, onDuplicate, onPdf, onDelete, duplicating }) {
  const allRef = useRef(null);
  const picked = workouts.filter(w => selectedIds.includes(w.id)).length;
  const all = workouts.length > 0 && picked === workouts.length;
  useEffect(() => { if (allRef.current) allRef.current.indeterminate = picked > 0 && !all; }, [picked, all]);

  const icon = (Icon, label, w, fn, disabled = false) => (
    <button type="button" className="st__icon" disabled={disabled} onClick={() => fn(w)} title={label} aria-label={`${label}: ${w.name}`}><Icon size={15} strokeWidth={1.75} aria-hidden="true" /></button>
  );

  return (
    <div className="st__box">
      <table className="st">
        <thead>
          <tr>
            <th className="st__c-check"><label title="Seleccionar todas"><input ref={allRef} type="checkbox" checked={all} onChange={onToggleAll} aria-label="Seleccionar todas" /></label></th>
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
              <tr key={w.id} className={on ? 'st__row--on' : ''} {...rowProps(w.id)}>
                <td className="st__c-check"><input type="checkbox" {...checkProps(w.id)} aria-label={`Seleccionar ${w.name}`} /></td>
                <td className="st__c-name">
                  <span className="st__name-box">
                    <button type="button" className="st__name" title={w.name} onClick={() => onOpen(w)}>{w.name}</button>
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
                <td className="st__c-date"><time dateTime={w.createdAt || undefined}>{w.createdAt ? formatDate(w.createdAt) : ''}</time></td>
                <td className="st__c-act">
                  <span className="st__acts">
                    <button type="button" className="st__assign" onClick={() => onAssign(w)} aria-label={`Asignar ${w.name}`}><Send size={13} strokeWidth={2} aria-hidden="true" /> Asignar</button>
                    {icon(Pencil, 'Editar', w, onEdit)}
                    {icon(Copy, 'Duplicar', w, onDuplicate, duplicating)}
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
