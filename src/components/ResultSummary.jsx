import { TriangleAlert, CircleCheck } from 'lucide-react';
import { formatDateTime } from '../utils/dateUtils';
import { discomfortSummary, hasDiscomfort, toJsDate, isReviewed } from '../utils/workoutResult';

const num = (v) => (v !== null && v !== undefined && v !== '' ? String(v).replace('.', ',') : null);
import './ResultSummary.css';

/* Lo que el deportista contó de una sesión (RPE, RIR, comentario, molestia)
   y si el entrenador ya la ha revisado. Se usa en la ficha del cliente, en
   el detalle de la sesión y en la pantalla Hoy. */
export default function ResultSummary({ result, showReview = true, compact = false }) {
  if (!result) return null;
  const val = (v) => (v !== null && v !== undefined && v !== '' ? v : '—');
  const reviewedAt = toJsDate(result.reviewedAt);

  return (
    <div className={`rs ${compact ? 'rs--compact' : ''}`}>
      <dl className="rs__metrics">
        {Number(result.wellbeing) > 0 && <div><dt>Bienestar</dt><dd>{result.wellbeing} de 5</dd></div>}
        <div><dt>RPE</dt><dd>{val(result.feedbackRpe)}</dd></div>
        <div><dt>RIR</dt><dd>{val(result.feedbackRir)}</dd></div>
        {result.durationMinutes ? <div><dt>Duración</dt><dd>{result.durationMinutes} min</dd></div> : null}
        {/* Cardio (fase 8): lo que apuntó el deportista al final de los bloques */}
        {num(result.cardioTotals?.timeMin) && <div><dt>Tiempo</dt><dd>{num(result.cardioTotals.timeMin)} min</dd></div>}
        {num(result.cardioTotals?.distanceKm) && <div><dt>Distancia</dt><dd>{num(result.cardioTotals.distanceKm)} km</dd></div>}
        {(num(result.cardioTotals?.hrAvg) || num(result.cardioTotals?.hrMax)) && (
          <div><dt>FC media/máx</dt><dd>{num(result.cardioTotals.hrAvg) || '—'}/{num(result.cardioTotals.hrMax) || '—'}</dd></div>
        )}
      </dl>

      {result.feedbackNotes && (
        <p className="rs__notes">“{result.feedbackNotes}”</p>
      )}

      {hasDiscomfort(result) && (
        <p className="rs__discomfort">
          <TriangleAlert size={15} strokeWidth={2} aria-hidden="true" />
          <span>Molestia: {discomfortSummary(result)}</span>
        </p>
      )}
      {result.discomfortReported === false && !compact && (
        <p className="rs__muted">Sin molestias</p>
      )}

      {showReview && isReviewed(result) && (
        <p className="rs__reviewed">
          <CircleCheck size={14} strokeWidth={2} aria-hidden="true" />
          <span>
            Revisado{reviewedAt ? ` el ${formatDateTime(reviewedAt)}` : ''}{result.reviewedByName ? ` por ${result.reviewedByName}` : ''}
          </span>
        </p>
      )}
    </div>
  );
}
