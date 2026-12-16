import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { assessmentPdfBlob } from '../../utils/assessmentPdf';
import { assessmentDateLabel } from '../../utils/assessments';
import { overlayCloseProps } from '../../utils/overlayClose';
import './assessment.css';

/* Ventana grande con el PDF de la valoración (iframe con un blob) y, arriba,
   Descargar y Cerrar. El PDF se crea al abrir; no se guarda en ningún sitio. */
export default function AssessmentPdfViewer({ assessment, client, coachName, onClose }) {
  const [file, setFile] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let url = '';
    try {
      const { blob, fileName } = assessmentPdfBlob(assessment, { client, coachName });
      url = URL.createObjectURL(blob);
      setFile({ url, fileName });
    } catch (err) {
      console.error('Error generando el PDF', err);
      setFailed(true);
    }
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [assessment, client, coachName]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-labelledby="apv-title" {...overlayCloseProps(onClose)}>
      <div className="el__modal modal--wide apv" onClick={e => e.stopPropagation()}>
        <div className="apv__head">
          <h2 id="apv-title" className="apv__title">Valoración {assessmentDateLabel(assessment.date)}</h2>
          {file && <a className="apv__btn" href={file.url} download={file.fileName}><Download size={15} aria-hidden="true" />Descargar</a>}
          <button type="button" className="apv__btn apv__btn--ghost" onClick={onClose}><X size={15} aria-hidden="true" />Cerrar</button>
        </div>
        {failed && <p className="apv__msg" role="alert">No se pudo generar el PDF.</p>}
        {file && <iframe className="apv__frame" title="Vista previa de la valoración" src={file.url} />}
      </div>
    </div>
  );
}
