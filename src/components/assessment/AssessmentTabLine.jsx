import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { savedAssessments, draftAssessment, assessmentDateLabel } from '../../utils/assessments';
import './assessment.css';

/* Lo de la valoración que va en la línea de las pestañas, a la derecha: fecha
   de la última, PDF, editar, anteriores y crear. Sin valoraciones, solo el botón. */
export default function AssessmentTabLine({ assessments, onOpenForm, onPdf }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !menuRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  if (!assessments) return null;
  const [last, ...previous] = savedAssessments(assessments);
  return (
    <div className="vl">
      {last && (
        <>
          <span className="vl__date">Última: {assessmentDateLabel(last.date)}</span>
          <button type="button" className="vl__link" onClick={() => onPdf(last, 'view')}>Ver completa (PDF)</button>
          <button type="button" className="vl__link" onClick={() => onOpenForm({ section: 'personal' })}>Editar</button>
          <button type="button" className="vl__link" onClick={() => onPdf(last, 'download')}>Descargar</button>
          {previous.length > 0 && (
            <div className="vl__prev" ref={menuRef}>
              <button type="button" className="vl__link" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                Anteriores ({previous.length})<ChevronDown size={13} strokeWidth={2.25} aria-hidden="true" />
              </button>
              {open && (
                <ul className="vl__menu">
                  {previous.map(a => (
                    <li key={a.id}>
                      <span>{assessmentDateLabel(a.date)}</span>
                      <button type="button" className="vl__link" aria-label={`Ver la valoración del ${assessmentDateLabel(a.date)}`} onClick={() => { setOpen(false); onPdf(a, 'view'); }}>Ver</button>
                      <button type="button" className="vl__link" aria-label={`Descargar la valoración del ${assessmentDateLabel(a.date)}`} onClick={() => { setOpen(false); onPdf(a, 'download'); }}>Descargar</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
      <button type="button" className="vl__create" onClick={() => onOpenForm({ create: true })}>
        <Plus size={14} strokeWidth={2.25} aria-hidden="true" />
        {draftAssessment(assessments) ? 'Continuar valoración' : 'Crear valoración'}
      </button>
    </div>
  );
}
