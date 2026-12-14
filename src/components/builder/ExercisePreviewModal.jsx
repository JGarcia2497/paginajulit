import { getYouTubeEmbedUrl, isYouTubeShorts } from '../../utils/youtubeHelpers';
import { overlayCloseProps } from '../../utils/overlayClose';

/* Ventana con el vídeo o la imagen y la descripción de un ejercicio (la que
   se abre desde el panel de ejercicios del constructor y de los ciclos). */
export default function ExercisePreviewModal({ exercise, onClose }) {
  return (
    <div className="el__modal-overlay" role="dialog" aria-modal="true" aria-label={exercise.name} {...overlayCloseProps(() => onClose())}>
      <div className="el__modal" style={{ maxWidth: '720px' }} onClick={e => e.stopPropagation()}>
        <div className="el__modal-header">
          <h2 className="el__modal-title">{exercise.name}</h2>
          <button className="el__modal-close" onClick={() => onClose()} aria-label="Cerrar">✕</button>
        </div>
        <div className="el__modal-body" style={{ padding: '0 24px 24px', fontSize: '0.8125rem', color: 'var(--gray-600)', lineHeight: '1.5' }}>
          {getYouTubeEmbedUrl(exercise.videoUrl) ? (
            <div className={`el__video-aspect wb__preview-video ${isYouTubeShorts(exercise.videoUrl) ? 'el__video-aspect--vertical' : ''}`}>
              <iframe
                src={`${getYouTubeEmbedUrl(exercise.videoUrl)}&autoplay=1`}
                title={`Vídeo de ${exercise.name}`}
                frameBorder="0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : exercise.image && (
            <img src={exercise.image} alt={exercise.name} className="wb__preview-img" />
          )}
          <p><strong>Descripción:</strong> {exercise.description || 'Sin descripción.'}</p>
          {exercise.technicalInstructions && <p style={{ marginTop: '8px' }}><strong>Instrucciones técnicas:</strong> {exercise.technicalInstructions}</p>}
          {exercise.videoUrl && !getYouTubeEmbedUrl(exercise.videoUrl) && (
            <p style={{ marginTop: '8px' }}>
              <a href={exercise.videoUrl} target="_blank" rel="noopener noreferrer">Ver vídeo</a>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
