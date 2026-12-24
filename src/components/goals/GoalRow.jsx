import { describeGoal, GOAL_STATUS } from '../../utils/goals';
import { parseKey } from '../today/todayUtils';
import './goals.css';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dayMonthYear = (key) => { const d = parseKey(key); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };

/* Una fila de un solo renglón: título, barra fina de progreso, "100 → 108 de
   120 kg" y fecha límite en gris. Al llegar a la meta, "Meta alcanzada" y un
   botón para marcarlo conseguido (no se cambia solo). */
export default function GoalRow({ goal, ctx, onEdit, onAchieve, showState = false }) {
  const d = describeGoal(goal, ctx);
  const active = goal.status === 'active';
  const state = GOAL_STATUS[goal.status] || GOAL_STATUS.active;
  const done = goal.status === 'achieved';
  const fill = done ? 100 : d.pct;
  return (
    <li className={`gl__row ${goal.status !== 'active' ? 'gl__row--off' : ''}`} style={{ '--gl-c': state.color }}>
      <span className="gl__side" aria-hidden="true" />
      {onEdit ? (
        <button type="button" className="gl__title gl__title--btn" onClick={() => onEdit(goal)}>{goal.title}</button>
      ) : (
        <span className="gl__title">{goal.title}</span>
      )}
      <span className="gl__bar" role={fill !== null ? 'progressbar' : undefined} aria-valuemin={0} aria-valuemax={100} aria-valuenow={fill ?? undefined} aria-label={fill !== null ? `Progreso de ${goal.title}` : undefined} aria-hidden={fill === null ? 'true' : undefined}>
        {fill !== null && <span className={`gl__fill ${d.reached || done ? 'gl__fill--done' : ''}`} style={{ width: `${fill}%` }} />}
      </span>
      {active && d.reached ? (
        <span className="gl__reached">
          <span className="gl__ok">Meta alcanzada</span>
          {onAchieve && <button type="button" className="gl__btn" onClick={() => onAchieve(goal)}>Marcar conseguido</button>}
        </span>
      ) : (
        <span className="gl__txt">{d.line}</span>
      )}
      <span className="gl__date">
        {active ? (goal.deadline ? dayMonthYear(goal.deadline) : '') : (showState ? `${state.label}${done && goal.achievedAt ? ` · ${dayMonthYear(goal.achievedAt)}` : ''}` : '')}
      </span>
    </li>
  );
}
