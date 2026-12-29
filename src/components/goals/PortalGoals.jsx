import { useEffect, useState } from 'react';
import { storage } from '../../services/storage';
import { activeGoalsSorted } from '../../utils/goals';
import { weightPointsOf } from '../../utils/tracking';
import GoalRow from './GoalRow';
import './goals.css';

/* Objetivos del deportista en su portal: solo lectura. Si no tiene ninguno,
   no se pinta nada. El peso sale de sus check-in y del que añade el entrenador (las
   valoraciones no las ve). */
const ok = (p) => p.catch(() => null);

export default function PortalGoals({ clientId }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      ok(storage.getClientGoals(clientId)), ok(storage.getClientMarkData(clientId)),
      ok(storage.getTestResults(clientId)), ok(storage.getTestDefinitions()), ok(storage.getClientCheckins(clientId)),
      ok(storage.getBodyWeights(clientId)),
    ]).then(([goals, markData, testResults, definitions, checkins, bodyWeights]) => {
      if (!alive) return;
      const weightPoints = weightPointsOf({ checkins: checkins || [], bodyWeights: bodyWeights || [] });
      setData({ goals: goals || [], ctx: { testResults: testResults || [], definitions: definitions || [], markMap: markData?.map || new Map(), weightPoints } });
    });
    return () => { alive = false; };
  }, [clientId]);

  if (!data) return null;
  const active = activeGoalsSorted(data.goals);
  const done = data.goals.filter(g => g.status === 'achieved').sort((a, b) => String(b.achievedAt || '').localeCompare(String(a.achievedAt || '')));
  const list = [...active, ...done];
  if (list.length === 0) return null;
  return (
    <section className="pgl" aria-label="Mis objetivos">
      <h3 className="wb__section-title">Mis objetivos</h3>
      <ul className="gl__list">{list.map(g => <GoalRow key={g.id} goal={g} ctx={data.ctx} showState />)}</ul>
    </section>
  );
}
