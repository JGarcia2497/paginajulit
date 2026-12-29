import { readFileSync } from 'fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';

let testEnv;

beforeAll(async () => {
  // Initialize testing environment with local rules
  testEnv = await initializeTestEnvironment({
    projectId: "julit-mock-project",
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();

  // --- SEEDS ---
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    // Perfiles en users/{uid}: es lo que consultan las reglas (getUserData()).
    const users = [
      { uid: 'ownerA', role: 'owner', organizationId: 'orgA', clientId: null },
      { uid: 'coachA', role: 'coach', organizationId: 'orgA', clientId: null },
      { uid: 'coachA2', role: 'coach', organizationId: 'orgA', clientId: null },
      { uid: 'clientA', role: 'client', organizationId: 'orgA', clientId: 'clientDocA' },
      { uid: 'clientA2', role: 'client', organizationId: 'orgA', clientId: 'clientDocA2' },
      { uid: 'pendingUser', role: 'client', organizationId: null, clientId: null },
      { uid: 'ownerB', role: 'owner', organizationId: 'orgB', clientId: null },
      { uid: 'coachB', role: 'coach', organizationId: 'orgB', clientId: null },
      { uid: 'clientB', role: 'client', organizationId: 'orgB', clientId: 'clientDocB' },
    ];
    for (const u of users) {
      await db.collection('users').doc(u.uid).set({ ...u, email: `${u.uid}@test.com`, status: 'active' });
    }

    // Org A setup
    await db.collection('organizations').doc('orgA').set({ name: 'Org A' });
    await db.collection('organization_members').doc('orgA_ownerA').set({ orgId: 'orgA', userId: 'ownerA', role: 'owner', status: 'active' });
    await db.collection('organization_members').doc('orgA_coachA').set({ orgId: 'orgA', userId: 'coachA', role: 'coach', status: 'active' });
    await db.collection('organization_members').doc('orgA_clientA').set({ orgId: 'orgA', userId: 'clientA', role: 'client', status: 'active' });
    await db.collection('client_profiles').doc('orgA_clientA_clientDocA').set({ orgId: 'orgA', userId: 'clientA', clientId: 'clientDocA' });
    
    await db.collection('clients').doc('clientDocA').set({ orgId: 'orgA', name: 'Mock Client A', coachId: 'coachA', linkedUserId: 'clientA' });
    await db.collection('clients').doc('clientDocA2').set({ orgId: 'orgA', name: 'Mock Client A2', coachId: 'coachA2', linkedUserId: 'clientA2' });

    // Datos sensibles (C1): uno por colección para cada cliente de orgA.
    for (const coll of ['anamnesis', 'test_results', 'private_notes', 'change_history']) {
      await db.collection(coll).doc(`${coll}_A`).set({ orgId: 'orgA', clientId: 'clientDocA', text: 'A' });
      await db.collection(coll).doc(`${coll}_A2`).set({ orgId: 'orgA', clientId: 'clientDocA2', text: 'A2' });
    }
    // Marcas (1RM): una por cliente de orgA.
    await db.collection('client_marks').doc('marks_A').set({ orgId: 'orgA', clientId: 'clientDocA', exerciseId: 'ex1', exerciseName: 'Sentadilla', value: 100, date: '2026-01-10', source: 'coach' });
    await db.collection('client_goals').doc('goal_A').set({ orgId: 'orgA', clientId: 'clientDocA', title: 'Sentadilla 140 kg', type: 'oneRm', exerciseId: 'ex1', exerciseName: 'Sentadilla', unit: 'kg', startValue: 100, targetValue: 140, currentValue: null, deadline: null, status: 'active' });
    await db.collection('client_goals').doc('goal_A2').set({ orgId: 'orgA', clientId: 'clientDocA2', title: 'Bajar peso', type: 'weight', startValue: 80, targetValue: 75, status: 'active' });
    await db.collection('client_limitations').doc('lim_A').set({ orgId: 'orgA', clientId: 'clientDocA', title: 'Dolor de rodilla', zone: 'Rodilla', since: '2026-11-03', status: 'active', note: '' });
    await db.collection('client_limitations').doc('lim_A2').set({ orgId: 'orgA', clientId: 'clientDocA2', title: 'Hombro', zone: 'Hombro', since: null, status: 'active' });
    await db.collection('client_marks').doc('marks_A2').set({ orgId: 'orgA', clientId: 'clientDocA2', exerciseId: 'ex1', exerciseName: 'Sentadilla', value: 80, date: '2026-01-10', source: 'coach' });
    await db.collection('cycles').doc('cycleA').set({ orgId: 'orgA', name: 'Ciclo A', weeks: 4, perWeek: 3, rows: [] });
    await db.collection('workouts').doc('workoutA').set({ orgId: 'orgA', name: 'Workout A' });
    await db.collection('workout_assignments').doc('assignmentA').set({ orgId: 'orgA', clientId: 'clientDocA' });
    await db.collection('workout_results').doc('resultA').set({ orgId: 'orgA', clientId: 'clientDocA' });

    // Org B setup
    await db.collection('organizations').doc('orgB').set({ name: 'Org B' });
    await db.collection('organization_members').doc('orgB_ownerB').set({ orgId: 'orgB', userId: 'ownerB', role: 'owner', status: 'active' });
    await db.collection('organization_members').doc('orgB_coachB').set({ orgId: 'orgB', userId: 'coachB', role: 'coach', status: 'active' });
    await db.collection('organization_members').doc('orgB_clientB').set({ orgId: 'orgB', userId: 'clientB', role: 'client', status: 'active' });
    await db.collection('client_profiles').doc('orgB_clientB_clientDocB').set({ orgId: 'orgB', userId: 'clientB', clientId: 'clientDocB' });
    
    await db.collection('clients').doc('clientDocB').set({ orgId: 'orgB', name: 'Mock Client B', coachId: 'coachB', linkedUserId: 'clientB' });
    await db.collection('workouts').doc('workoutB').set({ orgId: 'orgB', name: 'Workout B' });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

// --- HELPER CONTEXTS ---
function getDb(userId) {
  return testEnv.authenticatedContext(userId).firestore();
}
function getUnauthDb() {
  return testEnv.unauthenticatedContext().firestore();
}

// --- TESTS ---
describe('Firestore Security Rules', () => {

  describe('Aislamiento Multi-Tenant', () => {
    it('Coach A puede leer clientes de Org A', async () => {
      const db = getDb('coachA');
      // Como hace storage.getClients(): el coach filtra por su coachId.
      await assertSucceeds(db.collection('clients').where('orgId', '==', 'orgA').where('coachId', '==', 'coachA').get());
    });

    it('Coach A no puede leer clientes de Org B', async () => {
      const db = getDb('coachA');
      await assertFails(db.collection('clients').doc('clientDocB').get());
    });

    it('Owner A puede modificar orgA pero no orgB', async () => {
      const db = getDb('ownerA');
      await assertSucceeds(db.collection('organizations').doc('orgA').update({ name: 'New Name' }));
      await assertFails(db.collection('organizations').doc('orgB').update({ name: 'Hacked' }));
    });
    
    it('Coach A no puede modificar organization_members', async () => {
      const db = getDb('coachA');
      await assertFails(db.collection('organization_members').doc('orgA_coachA').update({ role: 'owner' }));
    });
  });

  describe('Estado del cliente (fase 11)', () => {
    it('Coach y owner pueden cambiar el estado de su ficha', async () => {
      await assertSucceeds(getDb('coachA').collection('clients').doc('clientDocA').update({ clientState: 'paused' }));
      await assertSucceeds(getDb('ownerA').collection('clients').doc('clientDocA').update({ clientState: 'left' }));
      await assertSucceeds(getDb('ownerA').collection('clients').doc('clientDocA').update({ clientState: 'active' }));
    });
    it('El historial de estados es una lista y no puede crecer sin límite (fase 12)', async () => {
      const ref = getDb('coachA').collection('clients').doc('clientDocA');
      await assertSucceeds(ref.update({ clientState: 'paused', clientStateLog: [{ date: '2026-12-24', state: 'paused' }] }));
      await assertFails(ref.update({ clientStateLog: 'pausa' }));
      await assertFails(ref.update({ clientStateLog: Array.from({ length: 201 }, () => ({ date: '2026-12-24', state: 'paused' })) }));
      await assertFails(getDb('clientA').collection('clients').doc('clientDocA').update({ clientStateLog: [] }));
    });
    it('Un estado que no existe se rechaza', async () => {
      await assertFails(getDb('coachA').collection('clients').doc('clientDocA').update({ clientState: 'vip' }));
    });
    it('El deportista no puede cambiar su propio estado', async () => {
      await assertFails(getDb('clientA').collection('clients').doc('clientDocA').update({ clientState: 'left' }));
    });
    it('Un coach no cambia el estado de la ficha de otro coach', async () => {
      await assertFails(getDb('coachA').collection('clients').doc('clientDocA2').update({ clientState: 'paused' }));
    });
  });

  describe('Restricciones de Cliente', () => {
    it('Cliente A puede leer su propio cliente en clients', async () => {
      const db = getDb('clientA');
      await assertSucceeds(db.collection('clients').doc('clientDocA').get());
    });

    it('Cliente A no puede leer otros clientes de su misma orgA', async () => {
      const db = getDb('clientA');
      // clientDocA2 es de la misma organización, pero no está vinculada a él.
      await assertFails(db.collection('clients').doc('clientDocA2').get());
    });

    it('Cliente A NO puede leer workouts de su OrgA', async () => {
      const db = getDb('clientA');
      await assertFails(db.collection('workouts').doc('workoutA').get());
      // Ni una cuenta pendiente de asignar.
      await assertFails(getDb('pendingUser').collection('workouts').doc('workoutA').get());
      // El entrenador sí.
      await assertSucceeds(getDb('coachA').collection('workouts').doc('workoutA').get());
    });

    it('Cliente A puede leer sus asignaciones', async () => {
      const db = getDb('clientA');
      await assertSucceeds(db.collection('workout_assignments').doc('assignmentA').get());
    });

    // Desde que no hay Cloud Functions el deportista escribe sus resultados
    // directamente (ver firestore.rules.sin-functions.test.js), pero nunca
    // los de otro deportista.
    it('Cliente A no puede escribir resultados de otro deportista', async () => {
      const db = getDb('clientA');
      await assertFails(db.collection('workout_results').doc('newResult').set({ orgId: 'orgA', clientId: 'clientDocA2' }));
    });
  });

  describe('Restricciones de Auditoría e Invitaciones', () => {
    // Sin Cloud Functions la web escribe en audit_logs y client_invitations,
    // pero solo entradas bien formadas (ver firestore.rules.sin-functions.test.js).
    it('Coach A no puede escribir en audit_logs sin firmar la entrada como suya', async () => {
      const db = getDb('coachA');
      await assertFails(db.collection('audit_logs').doc('log1').set({ orgId: 'orgA', action: 'test' }));
    });

    it('Coach A no puede crear invitaciones incompletas', async () => {
      const db = getDb('coachA');
      await assertFails(db.collection('client_invitations').doc('inv1').set({ orgId: 'orgA' }));
    });
  });
  // ── C1: anamnesis, test_results, private_notes y change_history ──
  describe('Datos sensibles del deportista (C1)', () => {
    const SENSIBLES = ['anamnesis', 'test_results', 'private_notes', 'change_history'];
    const LEGIBLES_POR_CLIENTE = ['anamnesis', 'test_results', 'change_history'];
    const byClient = (db, coll, clientId, orgId = 'orgA') =>
      db.collection(coll).where('orgId', '==', orgId).where('clientId', '==', clientId).get();

    for (const coll of SENSIBLES) {
      describe(coll, () => {
        it('Un usuario sin sesión no puede leer', async () => {
          await assertFails(getUnauthDb().collection(coll).doc(`${coll}_A`).get());
        });

        it('Un usuario registrado sin ficha no puede leer ni listar', async () => {
          const db = getDb('pendingUser');
          await assertFails(db.collection(coll).doc(`${coll}_A`).get());
          await assertFails(db.collection(coll).get());
          await assertFails(byClient(db, coll, 'clientDocA'));
        });

        it('El owner lee los de su organización, no los de otra', async () => {
          await assertSucceeds(byClient(getDb('ownerA'), coll, 'clientDocA'));
          await assertSucceeds(getDb('ownerA').collection(coll).where('orgId', '==', 'orgA').get());
          await assertFails(getDb('ownerB').collection(coll).doc(`${coll}_A`).get());
          await assertFails(getDb('ownerB').collection(coll).where('orgId', '==', 'orgA').get());
        });

        it('El entrenador lee los de sus clientes, no los de otros entrenadores', async () => {
          const db = getDb('coachA');
          await assertSucceeds(db.collection(coll).doc(`${coll}_A`).get());
          await assertSucceeds(byClient(db, coll, 'clientDocA'));
          await assertFails(db.collection(coll).doc(`${coll}_A2`).get());
          await assertFails(byClient(db, coll, 'clientDocA2'));
          await assertFails(db.collection(coll).where('orgId', '==', 'orgA').get());
          await assertFails(getDb('coachB').collection(coll).doc(`${coll}_A`).get());
        });

        it('El entrenador escribe en los de sus clientes, no en los de otros', async () => {
          const db = getDb('coachA');
          await assertSucceeds(db.collection(coll).doc('nuevo').set({ orgId: 'orgA', clientId: 'clientDocA' }));
          await assertSucceeds(db.collection(coll).doc(`${coll}_A`).update({ text: 'editado' }));
          await assertFails(db.collection(coll).doc('nuevo2').set({ orgId: 'orgA', clientId: 'clientDocA2' }));
          await assertFails(db.collection(coll).doc(`${coll}_A2`).update({ text: 'x' }));
          await assertFails(db.collection(coll).doc(`${coll}_A`).update({ clientId: 'clientDocA2' }));
          await assertFails(db.collection(coll).doc(`${coll}_A2`).delete());
          await assertSucceeds(db.collection(coll).doc(`${coll}_A`).delete());
        });

        it('El deportista no puede leer los de otro deportista', async () => {
          const db = getDb('clientA');
          await assertFails(db.collection(coll).doc(`${coll}_A2`).get());
          await assertFails(byClient(db, coll, 'clientDocA2'));
          await assertFails(db.collection(coll).where('orgId', '==', 'orgA').get());
        });
      });
    }

    for (const coll of LEGIBLES_POR_CLIENTE) {
      it(`El deportista lee sus propios ${coll}`, async () => {
        const db = getDb('clientA');
        await assertSucceeds(db.collection(coll).doc(`${coll}_A`).get());
        await assertSucceeds(byClient(db, coll, 'clientDocA'));
      });
    }

    it('El deportista nunca lee private_notes, ni las suyas', async () => {
      const db = getDb('clientA');
      await assertFails(db.collection('private_notes').doc('private_notes_A').get());
      await assertFails(byClient(db, 'private_notes', 'clientDocA'));
    });

    it('El deportista registra sus propios tests, pero no los de otros ni edita', async () => {
      const db = getDb('clientA');
      await assertSucceeds(db.collection('test_results').doc('mio').set({ orgId: 'orgA', clientId: 'clientDocA' }));
      await assertFails(db.collection('test_results').doc('ajeno').set({ orgId: 'orgA', clientId: 'clientDocA2' }));
      await assertFails(db.collection('test_results').doc('otraOrg').set({ orgId: 'orgB', clientId: 'clientDocA' }));
      await assertFails(db.collection('test_results').doc('test_results_A').update({ text: 'x' }));
      await assertFails(db.collection('test_results').doc('test_results_A').delete());
    });

    it('El deportista no escribe anamnesis, notas privadas ni historial', async () => {
      const db = getDb('clientA');
      for (const coll of ['anamnesis', 'private_notes', 'change_history']) {
        await assertFails(db.collection(coll).doc('x').set({ orgId: 'orgA', clientId: 'clientDocA' }));
        await assertFails(db.collection(coll).doc(`${coll}_A`).update({ text: 'x' }));
      }
    });
  });
  // ── Seguimiento de cargas en ejercicios (fase 10) ──
  describe('Seguimiento de cargas en ejercicios', () => {
    beforeEach(async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('exercises').doc('exTrack').set({ name: 'Sentadilla', kind: 'strength', trackLoads: false });
      });
    });

    it('El entrenador activa y quita el seguimiento', async () => {
      const ref = getDb('coachA').collection('exercises').doc('exTrack');
      await assertSucceeds(ref.set({ trackLoads: true }, { merge: true }));
      await assertSucceeds(ref.set({ trackLoads: false }, { merge: true }));
    });

    it('El deportista lo ve pero no lo cambia', async () => {
      const ref = getDb('clientA').collection('exercises').doc('exTrack');
      await assertSucceeds(ref.get());
      await assertFails(ref.set({ trackLoads: true }, { merge: true }));
    });
  });

  // ── Tests periódicos y saltos (fase 10) ──
  describe('Tests periódicos y saltos', () => {
    const result = (clientId, extra = {}) => ({
      orgId: 'orgA', clientId, testDefinitionId: 'defCmj', performedAt: '2026-12-10T10:00:00.000Z', numericValue: 38.5, unit: 'cm',
      extras: [{ label: 'Tiempo de vuelo', value: 560, unit: 'ms' }], ...extra
    });

    it('El entrenador crea tests con frecuencia y de salto; el deportista solo los lee', async () => {
      const def = { name: 'CMJ', orgId: 'orgA', isJump: true, frequencyWeeks: 4, unit: 'cm' };
      await assertSucceeds(getDb('coachA').collection('test_definitions').doc('defCmj').set(def));
      await assertFails(getDb('clientA').collection('test_definitions').doc('defX').set(def));
      await assertSucceeds(getDb('clientA').collection('test_definitions').doc('defCmj').get());
      await assertFails(getDb('clientA').collection('test_definitions').doc('defCmj').update({ frequencyWeeks: 1 }));
    });

    it('El entrenador guarda un salto con métricas extra y lo corrige', async () => {
      const ref = getDb('coachA').collection('test_results').doc('jumpA');
      await assertSucceeds(ref.set(result('clientDocA')));
      await assertSucceeds(ref.update({ numericValue: 40, extras: [{ label: 'RSI', value: 1.9, unit: '' }] }));
    });

    it('El deportista lee los suyos pero no corrige los resultados guardados', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('test_results').doc('jumpRead').set(result('clientDocA'));
      });
      const db = getDb('clientA');
      await assertSucceeds(db.collection('test_results').where('orgId', '==', 'orgA').where('clientId', '==', 'clientDocA').get());
      await assertFails(db.collection('test_results').doc('jumpRead').update({ numericValue: 99 }));
    });

    it('No se guardan resultados en la ficha de otro deportista', async () => {
      await assertFails(getDb('clientA').collection('test_results').doc('jumpOther').set(result('clientDocA2')));
    });
  });

  // ── Carga de entrenamiento (fase 10) ──
  describe('Carga de entrenamiento', () => {
    const result = (clientId, extra = {}) => ({
      orgId: 'orgA', clientId, status: 'submitted', feedbackRpe: 7, durationMinutes: 50, sessionLoad: 350, ...extra
    });

    it('El deportista guarda la duración y la carga de su sesión, y las corrige', async () => {
      const db = getDb('clientA');
      const ref = db.collection('workout_results').doc('loadOwn');
      await assertSucceeds(ref.set(result('clientDocA')));
      await assertSucceeds(ref.update({ durationMinutes: 55, sessionLoad: 385 }));
    });

    it('No puede guardarlas en la sesión de otro deportista', async () => {
      const db = getDb('clientA');
      await assertFails(db.collection('workout_results').doc('loadOther').set(result('clientDocA2')));
    });

    it('El deportista lee las suyas y el entrenador las de su ficha', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('workout_results').doc('loadRead').set(result('clientDocA'));
      });
      const q = (db) => db.collection('workout_results').where('orgId', '==', 'orgA').where('clientId', '==', 'clientDocA').get();
      await assertSucceeds(q(getDb('clientA')));
      await assertSucceeds(q(getDb('ownerA')));
    });
  });

  // ── Check-in semanal (fase 10) ──
  describe('Check-in semanal', () => {
    const wk = '2026-12-13';
    const checkin = (clientId, extra = {}) => ({
      id: `${clientId}_${wk}`, orgId: 'orgA', clientId, weekKey: wk, status: 'submitted',
      wellness: { sleep: 4, fatigue: 3, soreness: 2, stress: 4, mood: 5 }, wellnessScore: 3.6,
      submittedAt: '2026-12-13T10:00:00.000Z', createdAt: '2026-12-13T10:00:00.000Z', ...extra
    });
    const ref = (db, clientId) => db.collection('checkins').doc(`${clientId}_${wk}`);
    const byClient = (db, clientId, orgId = 'orgA') =>
      db.collection('checkins').where('orgId', '==', orgId).where('clientId', '==', clientId).get();

    beforeEach(async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await ref(db, 'clientDocA2').set(checkin('clientDocA2'));
      });
    });

    it('El deportista crea el suyo una vez y no lo puede cambiar ni borrar', async () => {
      const db = getDb('clientA');
      await assertSucceeds(ref(db, 'clientDocA').set(checkin('clientDocA')));
      await assertFails(ref(db, 'clientDocA').update({ 'wellness.sleep': 1 }));
      await assertFails(ref(db, 'clientDocA').delete());
    });

    it('El deportista no escribe el de otro, ni con otro id, ni de otra organización', async () => {
      const db = getDb('clientA');
      await assertFails(ref(db, 'clientDocA2').set(checkin('clientDocA2', { weekKey: '2026-12-06', id: 'clientDocA2_2026-12-06' })));
      await assertFails(db.collection('checkins').doc('otro').set(checkin('clientDocA')));
      await assertFails(ref(db, 'clientDocA').set(checkin('clientDocA', { orgId: 'orgB' })));
    });

    it('Las escalas solo valen de 1 a 5 y no se cuelan campos', async () => {
      const db = getDb('clientA');
      await assertFails(ref(db, 'clientDocA').set(checkin('clientDocA', { wellness: { sleep: 6 } })));
      await assertFails(ref(db, 'clientDocA').set(checkin('clientDocA', { wellness: { sleep: 0 } })));
      await assertFails(ref(db, 'clientDocA').set(checkin('clientDocA', { wellness: { energia: 3 } })));
      await assertFails(ref(db, 'clientDocA').set(checkin('clientDocA', { extra: 'x' })));
      await assertFails(ref(db, 'clientDocA').set(checkin('clientDocA', { answers: Array.from({ length: 41 }, (_, i) => ({ q: i })) })));
      await assertSucceeds(ref(db, 'clientDocA').set(checkin('clientDocA', { answers: [{ q: 'q1', value: 4 }], weight: 72.5 })));
    });

    it('El deportista no se pone la revisión del entrenador', async () => {
      await assertFails(ref(getDb('clientA'), 'clientDocA').set(checkin('clientDocA', { reviewedAt: '2026-12-14T10:00:00.000Z', reviewedBy: 'coachA' })));
    });

    it('El deportista lee los suyos y no los de otro', async () => {
      const db = getDb('clientA');
      await assertSucceeds(byClient(db, 'clientDocA'));
      await assertFails(byClient(db, 'clientDocA2'));
      await assertFails(ref(db, 'clientDocA2').get());
    });

    it('El entrenador lee los de sus clientes y solo marca la revisión y su respuesta', async () => {
      const db = getDb('coachA2');
      await assertSucceeds(byClient(db, 'clientDocA2'));
      await assertFails(byClient(db, 'clientDocA'));
      await assertFails(byClient(getDb('coachA'), 'clientDocA2'));
      await assertSucceeds(ref(db, 'clientDocA2').update({ reviewedAt: '2026-12-14T10:00:00.000Z', reviewedBy: 'coachA2', reviewedByName: 'Coach', coachReply: 'Bien', coachReplyAt: '2026-12-14T10:00:00.000Z', updatedAt: '2026-12-14T10:00:00.000Z' }));
      await assertFails(ref(db, 'clientDocA2').update({ 'wellness.sleep': 1 }));
      await assertFails(ref(db, 'clientDocA2').update({ reviewedBy: 'coachA' }));
    });

    it('El owner lee los de su organización, no los de otra', async () => {
      await assertSucceeds(byClient(getDb('ownerA'), 'clientDocA2'));
      await assertFails(byClient(getDb('ownerB'), 'clientDocA2'));
      await assertFails(ref(getDb('ownerB'), 'clientDocA2').get());
    });

    it('Sin sesión no se lee nada', async () => {
      await assertFails(ref(getUnauthDb(), 'clientDocA2').get());
    });
  });

  describe('Plantillas de mensaje (fase 11)', () => {
    const plantillas = (orgId, extra = {}) => ({ id: orgId, orgId, sessionAssigned: 'Hola {nombre}', sessionMissed: 'Hola {nombre}, {sesión}', free: 'Hola {nombre}', updatedAt: '2026-12-01T10:00:00.000Z', ...extra });
    const ref = (db, org) => db.collection('message_templates').doc(org);

    it('Las leen y editan el entrenador y el owner de su organización', async () => {
      await assertSucceeds(ref(getDb('coachA'), 'orgA').set(plantillas('orgA')));
      await assertSucceeds(ref(getDb('ownerA'), 'orgA').get());
      await assertSucceeds(ref(getDb('coachA'), 'orgA').update({ free: 'Otro texto' }));
    });
    it('El deportista no las lee ni las escribe', async () => {
      await assertFails(ref(getDb('clientA'), 'orgA').get());
      await assertFails(ref(getDb('clientA'), 'orgA').set(plantillas('orgA')));
    });
    it('No se leen ni se escriben en otra organización', async () => {
      await assertFails(ref(getDb('coachA'), 'orgB').set(plantillas('orgB')));
      await assertFails(ref(getDb('coachB'), 'orgA').set(plantillas('orgA')));
    });
    it('Rechaza campos de más, tipos raros y textos enormes', async () => {
      await assertFails(ref(getDb('coachA'), 'orgA').set(plantillas('orgA', { extra: 1 })));
      await assertFails(ref(getDb('coachA'), 'orgA').set(plantillas('orgA', { free: 5 })));
      await assertFails(ref(getDb('coachA'), 'orgA').set(plantillas('orgA', { free: 'x'.repeat(1001) })));
      await assertFails(ref(getDb('coachA'), 'orgA').set(plantillas('orgA', { id: 'otra' })));
    });
    it('Sin sesión no se lee nada', async () => {
      await assertFails(ref(getUnauthDb(), 'orgA').get());
    });
  });

  describe('Plantilla del check-in', () => {
    const plantilla = (orgId, extra = {}) => ({ id: orgId, orgId, dayOfWeek: 6, questions: [{ id: 'a', type: 'scale', label: 'Sueño' }], updatedAt: '2026-12-01T10:00:00.000Z', ...extra });

    beforeEach(async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('checkin_templates').doc('orgA').set(plantilla('orgA'));
      });
    });

    it('La leen los de la organización (deportista incluido), no los de otra', async () => {
      await assertSucceeds(getDb('clientA').collection('checkin_templates').doc('orgA').get());
      await assertSucceeds(getDb('coachA').collection('checkin_templates').doc('orgA').get());
      await assertFails(getDb('clientB').collection('checkin_templates').doc('orgA').get());
      await assertFails(getDb('pendingUser').collection('checkin_templates').doc('orgA').get());
      await assertFails(getUnauthDb().collection('checkin_templates').doc('orgA').get());
    });

    it('La edita el entrenador u owner de su organización', async () => {
      await assertSucceeds(getDb('coachA').collection('checkin_templates').doc('orgA').set(plantilla('orgA', { dayOfWeek: 5 })));
      await assertSucceeds(getDb('ownerA').collection('checkin_templates').doc('orgA').set(plantilla('orgA')));
      await assertFails(getDb('coachB').collection('checkin_templates').doc('orgA').set(plantilla('orgA')));
    });

    it('El deportista no la toca', async () => {
      const ref = getDb('clientA').collection('checkin_templates').doc('orgA');
      await assertFails(ref.set(plantilla('orgA')));
      await assertFails(ref.delete());
    });

    it('Valida el día, el id y el tamaño', async () => {
      const ref = getDb('coachA').collection('checkin_templates').doc('orgA');
      await assertFails(ref.set(plantilla('orgA', { dayOfWeek: 7 })));
      await assertFails(ref.set(plantilla('orgA', { id: 'otra' })));
      await assertFails(ref.set(plantilla('orgA', { extra: 1 })));
      await assertFails(ref.set(plantilla('orgA', { questions: Array.from({ length: 31 }, (_, i) => ({ id: `q${i}` })) })));
    });
  });

  // ── Valoraciones (fase 9d) ──
  describe('Valoraciones', () => {
    const val = (clientId, extra = {}) => ({ id: 'v', orgId: 'orgA', clientId, status: 'draft', date: null, createdBy: 'coachA', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', sections: { injuries: { current: 'Rodilla' } }, quant: [{ testDefinitionId: 't1', value: 30 }], ...extra });
    const col = (db, clientId) => db.collection('clients').doc(clientId).collection('assessments');

    it('Sin sesión o sin ficha no se leen ni escriben', async () => {
      await assertFails(col(getUnauthDb(), 'clientDocA').get());
      await assertFails(col(getDb('pendingUser'), 'clientDocA').get());
      await assertFails(col(getDb('pendingUser'), 'clientDocA').doc('x').set(val('clientDocA')));
    });

    it('El entrenador lee y escribe las de sus clientes, no las de otros', async () => {
      const db = getDb('coachA');
      await assertSucceeds(col(db, 'clientDocA').doc('v1').set(val('clientDocA')));
      await assertSucceeds(col(db, 'clientDocA').get());
      await assertSucceeds(col(db, 'clientDocA').doc('v1').update({ status: 'saved', date: '2026-12-12', savedAt: '2026-12-12T10:00:00.000Z' }));
      await assertFails(col(db, 'clientDocA2').get());
      await assertFails(col(db, 'clientDocA2').doc('v2').set(val('clientDocA2')));
      await assertSucceeds(col(db, 'clientDocA').doc('v1').delete());
    });

    it('El owner escribe las de su organización, no las de otra', async () => {
      await assertSucceeds(col(getDb('ownerA'), 'clientDocA2').doc('v2').set(val('clientDocA2')));
      await assertFails(col(getDb('ownerB'), 'clientDocA').get());
      await assertFails(col(getDb('ownerB'), 'clientDocA').doc('v3').set(val('clientDocA')));
    });

    it('El deportista no ve ni las suyas ni las de otro', async () => {
      await getDb('ownerA').collection('clients').doc('clientDocA').collection('assessments').doc('mia').set(val('clientDocA'));
      const db = getDb('clientA');
      await assertFails(col(db, 'clientDocA').get());
      await assertFails(col(db, 'clientDocA').doc('mia').get());
      await assertFails(col(db, 'clientDocA').doc('nueva').set(val('clientDocA')));
      await assertFails(col(db, 'clientDocA2').get());
    });

    it('Una valoración tiene que ser válida', async () => {
      const db = getDb('coachA');
      await assertFails(col(db, 'clientDocA').doc('a1').set(val('clientDocA', { status: 'hecha' })));
      await assertFails(col(db, 'clientDocA').doc('a2').set(val('clientDocA', { date: '12 de diciembre' })));
      await assertFails(col(db, 'clientDocA').doc('a3').set(val('clientDocA', { extra: 'x' })));
      await assertFails(col(db, 'clientDocA').doc('a4').set(val('clientDocA', { sections: 'texto' })));
      await assertFails(col(db, 'clientDocA').doc('a5').set(val('clientDocA', { clientId: 'clientDocA2' })));
      await assertFails(col(db, 'clientDocA').doc('a6').set(val('clientDocA', { orgId: 'orgB' })));
      await assertFails(col(db, 'clientDocA').doc('a7').set(val('clientDocA', { quant: Array.from({ length: 81 }, () => ({})) })));
    });
  });

  // ── Objetivos y limitantes del deportista (fase 9c) ──
  describe('Objetivos y limitantes', () => {
    const objetivo = (clientId, extra = {}) => ({ id: 'g', createdBy: 'coachA', createdAt: '2026-02-01T10:00:00.000Z', updatedAt: '2026-02-01T10:00:00.000Z', orgId: 'orgA', clientId, title: 'Press banca 100 kg', type: 'oneRm', exerciseId: 'ex2', exerciseName: 'Press banca', unit: 'kg', startValue: 80, targetValue: 100, currentValue: null, targetText: null, deadline: '2026-06-30', status: 'active', ...extra });
    const limitante = (clientId, extra = {}) => ({ id: 'l', createdBy: 'coachA', createdAt: '2026-02-01T10:00:00.000Z', updatedAt: '2026-02-01T10:00:00.000Z', orgId: 'orgA', clientId, title: 'Tendinitis', zone: 'Codo', since: '2026-01-15', status: 'active', note: 'Evitar dominadas', ...extra });
    const byClient = (db, coll, clientId, orgId = 'orgA') =>
      db.collection(coll).where('orgId', '==', orgId).where('clientId', '==', clientId).get();

    it('Sin sesión o sin ficha no se leen', async () => {
      await assertFails(getUnauthDb().collection('client_goals').doc('goal_A').get());
      await assertFails(getDb('pendingUser').collection('client_limitations').doc('lim_A').get());
      await assertFails(byClient(getDb('pendingUser'), 'client_goals', 'clientDocA'));
    });

    it('El entrenador lee y escribe los de sus clientes, no los de otros', async () => {
      const db = getDb('coachA');
      await assertSucceeds(byClient(db, 'client_goals', 'clientDocA'));
      await assertSucceeds(byClient(db, 'client_limitations', 'clientDocA'));
      await assertFails(byClient(db, 'client_goals', 'clientDocA2'));
      await assertFails(byClient(db, 'client_limitations', 'clientDocA2'));
      await assertSucceeds(db.collection('client_goals').doc('nuevo').set(objetivo('clientDocA')));
      await assertSucceeds(db.collection('client_limitations').doc('nueva').set(limitante('clientDocA')));
      await assertFails(db.collection('client_goals').doc('ajeno').set(objetivo('clientDocA2')));
      await assertFails(db.collection('client_limitations').doc('ajena').set(limitante('clientDocA2')));
      await assertFails(db.collection('client_goals').doc('goal_A2').delete());
      await assertFails(db.collection('client_limitations').doc('lim_A2').delete());
      await assertSucceeds(db.collection('client_goals').doc('goal_A').update({ status: 'achieved' }));
      await assertSucceeds(db.collection('client_limitations').doc('lim_A').delete());
    });

    it('El owner escribe los de su organización, no los de otra', async () => {
      await assertSucceeds(getDb('ownerA').collection('client_goals').doc('nuevo').set(objetivo('clientDocA2')));
      await assertSucceeds(getDb('ownerA').collection('client_limitations').doc('nueva').set(limitante('clientDocA2')));
      await assertFails(getDb('ownerB').collection('client_goals').doc('goal_A').get());
      await assertFails(getDb('ownerB').collection('client_limitations').doc('x').set(limitante('clientDocA')));
    });

    it('El deportista ve los suyos, no los de otro, y no escribe ninguno', async () => {
      const db = getDb('clientA');
      await assertSucceeds(db.collection('client_goals').doc('goal_A').get());
      await assertSucceeds(byClient(db, 'client_goals', 'clientDocA'));
      await assertSucceeds(byClient(db, 'client_limitations', 'clientDocA'));
      await assertFails(db.collection('client_goals').doc('goal_A2').get());
      await assertFails(byClient(db, 'client_limitations', 'clientDocA2'));
      await assertFails(db.collection('client_goals').doc('mio').set(objetivo('clientDocA')));
      await assertFails(db.collection('client_limitations').doc('mia').set(limitante('clientDocA')));
      await assertFails(db.collection('client_goals').doc('goal_A').update({ status: 'achieved' }));
      await assertFails(db.collection('client_limitations').doc('lim_A').update({ status: 'resolved' }));
      await assertFails(db.collection('client_goals').doc('goal_A').delete());
      await assertFails(db.collection('client_limitations').doc('lim_A').delete());
    });

    it('Un objetivo conseguido guarda su fecha; una fecha mal escrita se rechaza (fase 12)', async () => {
      const db = getDb('coachA');
      await assertSucceeds(db.collection('client_goals').doc('goal_A').update({ status: 'achieved', achievedAt: '2026-12-24' }));
      await assertFails(db.collection('client_goals').doc('goal_A').update({ achievedAt: 'ayer' }));
      await assertFails(db.collection('client_goals').doc('goal_A').update({ achievedAt: 20261224 }));
    });

    it('Un objetivo y una limitante tienen que ser válidos', async () => {
      const db = getDb('coachA');
      await assertFails(db.collection('client_goals').doc('v1').set(objetivo('clientDocA', { title: '' })));
      await assertFails(db.collection('client_goals').doc('v2').set(objetivo('clientDocA', { type: 'otro' })));
      await assertFails(db.collection('client_goals').doc('v3').set(objetivo('clientDocA', { status: 'hecho' })));
      await assertFails(db.collection('client_goals').doc('v4').set(objetivo('clientDocA', { targetValue: '100' })));
      await assertFails(db.collection('client_goals').doc('v5').set(objetivo('clientDocA', { deadline: 'junio' })));
      await assertFails(db.collection('client_goals').doc('v6').set(objetivo('clientDocA', { extra: 'x' })));
      await assertFails(db.collection('client_limitations').doc('v7').set(limitante('clientDocA', { status: 'curada' })));
      await assertFails(db.collection('client_limitations').doc('v8').set(limitante('clientDocA', { since: 'enero' })));
      await assertFails(db.collection('client_limitations').doc('v9').set(limitante('clientDocA', { title: 'x'.repeat(121) })));
      await assertFails(db.collection('client_limitations').doc('v10').set(limitante('clientDocA', { extra: 1 })));
      await assertSucceeds(db.collection('client_goals').doc('ok1').set(objetivo('clientDocA', { type: 'text', startValue: null, targetValue: null, deadline: null, targetText: 'Correr 10 km' })));
    });

    it('No se cambian de deportista', async () => {
      await assertFails(getDb('coachA').collection('client_goals').doc('goal_A').update({ clientId: 'clientDocA2' }));
      await assertFails(getDb('coachA').collection('client_limitations').doc('lim_A').update({ clientId: 'clientDocA2' }));
    });
  });

  // ── Marcas (1RM) del deportista ──
  describe('Marcas (1RM)', () => {
    const marca = (clientId, extra = {}) => ({ id: 'm', createdBy: 'coachA', createdAt: '2026-02-01T10:00:00.000Z', orgId: 'orgA', clientId, exerciseId: 'ex1', exerciseName: 'Sentadilla', value: 120, date: '2026-02-01', source: 'coach', ...extra });
    const byClient = (db, clientId, orgId = 'orgA') =>
      db.collection('client_marks').where('orgId', '==', orgId).where('clientId', '==', clientId).get();

    it('Sin sesión o sin ficha no se leen', async () => {
      await assertFails(getUnauthDb().collection('client_marks').doc('marks_A').get());
      await assertFails(getDb('pendingUser').collection('client_marks').doc('marks_A').get());
      await assertFails(byClient(getDb('pendingUser'), 'clientDocA'));
    });

    it('El entrenador lee y escribe las de sus clientes, no las de otros', async () => {
      const db = getDb('coachA');
      await assertSucceeds(byClient(db, 'clientDocA'));
      await assertFails(byClient(db, 'clientDocA2'));
      await assertSucceeds(db.collection('client_marks').doc('nueva').set(marca('clientDocA')));
      await assertFails(db.collection('client_marks').doc('ajena').set(marca('clientDocA2')));
      await assertFails(db.collection('client_marks').doc('marks_A2').delete());
      await assertSucceeds(db.collection('client_marks').doc('marks_A').delete());
    });

    it('El owner escribe las de su organización, no las de otra', async () => {
      await assertSucceeds(getDb('ownerA').collection('client_marks').doc('nueva').set(marca('clientDocA2')));
      await assertFails(getDb('ownerB').collection('client_marks').doc('marks_A').get());
      await assertFails(getDb('ownerB').collection('client_marks').doc('x').set(marca('clientDocA')));
    });

    it('El deportista ve las suyas, no las de otro, y no escribe ninguna', async () => {
      const db = getDb('clientA');
      await assertSucceeds(db.collection('client_marks').doc('marks_A').get());
      await assertSucceeds(byClient(db, 'clientDocA'));
      await assertFails(db.collection('client_marks').doc('marks_A2').get());
      await assertFails(byClient(db, 'clientDocA2'));
      await assertFails(db.collection('client_marks').doc('mia').set(marca('clientDocA')));
      await assertFails(db.collection('client_marks').doc('marks_A').update({ value: 200 }));
      await assertFails(db.collection('client_marks').doc('marks_A').delete());
    });

    it('Una marca tiene que ser válida', async () => {
      const db = getDb('coachA');
      await assertFails(db.collection('client_marks').doc('v1').set(marca('clientDocA', { value: -5 })));
      await assertFails(db.collection('client_marks').doc('v2').set(marca('clientDocA', { value: 5000 })));
      await assertFails(db.collection('client_marks').doc('v3').set(marca('clientDocA', { value: '100' })));
      await assertFails(db.collection('client_marks').doc('v4').set(marca('clientDocA', { date: '1 de enero' })));
      await assertFails(db.collection('client_marks').doc('v5').set(marca('clientDocA', { extra: 'x' })));
      await assertFails(db.collection('client_marks').doc('v6').set(marca('clientDocA', { source: 'test' })));
    });

    it('La serie de la marca (kilos, repeticiones, RIR) es opcional y con valores posibles', async () => {
      const db = getDb('coachA');
      await assertSucceeds(db.collection('client_marks').doc('s1').set(marca('clientDocA', { load: 112.5, reps: 4, rir: 1 })));
      await assertSucceeds(db.collection('client_marks').doc('s2').set(marca('clientDocA', { load: null, reps: null, rir: null })));
      await assertSucceeds(db.collection('client_marks').doc('marks_A').update({ load: 100, reps: 1, rir: null }));
      for (const [i, extra] of [{ load: 0 }, { load: 2000 }, { load: '100' }, { reps: 0 }, { reps: 13 }, { reps: 4.5 }, { rir: -1 }, { rir: 11 }].entries()) {
        await assertFails(db.collection('client_marks').doc(`b${i}`).set(marca('clientDocA', extra)));
      }
    });

    it('Las de un entrenamiento van ligadas a su resultado y no se repiten', async () => {
      const db = getDb('coachA');
      const de = (extra) => marca('clientDocA', { resultId: 'res1', source: 'record', dismissed: false, load: 110, reps: 1, rir: 0, ...extra });
      await assertSucceeds(db.collection('client_marks').doc('res1_ex1').set(de()));
      await assertSucceeds(db.collection('client_marks').doc('res1_ex1').update({ dismissed: true }));
      await assertSucceeds(db.collection('client_marks').doc('res1_ex1').set(de({ source: 'test_day' })));
      await assertFails(db.collection('client_marks').doc('otro').set(de()));
      await assertFails(db.collection('client_marks').doc('res1_ex2').set(de()));
      await assertFails(db.collection('client_marks').doc('res1_ex1').set(de({ dismissed: 'si' })));
      await assertFails(db.collection('client_marks').doc('res1_ex1').set(de({ source: 'coach' })));
      const { resultId: _r, ...sinResultado } = de();
      await assertFails(db.collection('client_marks').doc('res1_ex1').set(sinResultado));
      await assertFails(getDb('clientA').collection('client_marks').doc('res1_ex1').set(de()));
      await assertFails(getDb('clientA').collection('client_marks').doc('res1_ex1').update({ dismissed: true }));
    });

    it('Una marca no se cambia de deportista', async () => {
      await assertFails(getDb('coachA').collection('client_marks').doc('marks_A').update({ clientId: 'clientDocA2' }));
      await assertSucceeds(getDb('coachA').collection('client_marks').doc('marks_A').update({ value: 105 }));
    });
  });

  // ── Peso corporal añadido por el entrenador (fase 14) ──
  describe('Peso corporal', () => {
    const peso = (clientId, extra = {}) => ({ id: 'w', orgId: 'orgA', clientId, value: 80.5, date: '2026-12-01', createdBy: 'coachA', createdAt: 'x', updatedAt: 'x', ...extra });
    const byClient = (db, clientId) => db.collection('body_weights').where('orgId', '==', 'orgA').where('clientId', '==', clientId).get();

    it('Entrenador y owner lo gestionan; el entrenador, solo el de sus clientes', async () => {
      const db = getDb('coachA');
      await assertSucceeds(db.collection('body_weights').doc('w').set(peso('clientDocA')));
      await assertSucceeds(byClient(db, 'clientDocA'));
      await assertSucceeds(db.collection('body_weights').doc('w').update({ value: 81 }));
      await assertFails(db.collection('body_weights').doc('w').update({ clientId: 'clientDocA2' }));
      await assertFails(db.collection('body_weights').doc('w2').set(peso('clientDocA2')));
      await assertFails(byClient(db, 'clientDocA2'));
      await assertSucceeds(getDb('ownerA').collection('body_weights').doc('w2').set(peso('clientDocA2')));
      await assertFails(getDb('ownerB').collection('body_weights').doc('w').get());
      await assertSucceeds(db.collection('body_weights').doc('w').delete());
    });

    it('El deportista lee el suyo y no lo escribe', async () => {
      await assertSucceeds(getDb('coachA').collection('body_weights').doc('w').set(peso('clientDocA')));
      const db = getDb('clientA');
      await assertSucceeds(byClient(db, 'clientDocA'));
      await assertFails(byClient(db, 'clientDocA2'));
      await assertFails(db.collection('body_weights').doc('mio').set(peso('clientDocA')));
      await assertFails(db.collection('body_weights').doc('w').update({ value: 70 }));
      await assertFails(db.collection('body_weights').doc('w').delete());
      await assertFails(getUnauthDb().collection('body_weights').doc('w').get());
    });

    it('El peso tiene que ser válido', async () => {
      const db = getDb('coachA');
      for (const [i, extra] of [{ value: 10 }, { value: 500 }, { value: '80' }, { date: 'ayer' }, { nota: 'x' }].entries()) {
        await assertFails(db.collection('body_weights').doc(`b${i}`).set(peso('clientDocA', extra)));
      }
    });
  });

  // ── Ciclos ──
  describe('Ciclos', () => {
    it('Entrenador y owner de la organización los leen y escriben', async () => {
      for (const uid of ['coachA', 'ownerA']) {
        const db = getDb(uid);
        await assertSucceeds(db.collection('cycles').where('orgId', '==', 'orgA').get());
        await assertSucceeds(db.collection('cycles').doc('cycleA').get());
        await assertSucceeds(db.collection('cycles').doc(`nuevo_${uid}`).set({ orgId: 'orgA', name: 'Nuevo', weeks: 4, perWeek: 3, rows: [] }));
        await assertSucceeds(db.collection('cycles').doc('cycleA').update({ name: 'Editado' }));
      }
      await assertSucceeds(getDb('coachA').collection('cycles').doc('cycleA').delete());
    });

    it('Otra organización no los ve ni los toca', async () => {
      const db = getDb('coachB');
      await assertFails(db.collection('cycles').doc('cycleA').get());
      await assertFails(db.collection('cycles').where('orgId', '==', 'orgA').get());
      await assertFails(db.collection('cycles').doc('x').set({ orgId: 'orgA', name: 'x' }));
      await assertFails(db.collection('cycles').doc('cycleA').update({ name: 'x' }));
      await assertFails(db.collection('cycles').doc('cycleA').delete());
    });

    it('No se puede mover un ciclo a otra organización', async () => {
      await assertFails(getDb('coachA').collection('cycles').doc('cycleA').update({ orgId: 'orgB' }));
    });

    it('El deportista y quien no ha entrado no los leen ni los escriben', async () => {
      for (const db of [getDb('clientA'), getDb('pendingUser'), getUnauthDb()]) {
        await assertFails(db.collection('cycles').doc('cycleA').get());
        await assertFails(db.collection('cycles').doc('y').set({ orgId: 'orgA', name: 'y' }));
      }
    });
  });

  // ── Ejercicios favoritos: cada entrenador en su propio perfil ──
  describe('Ejercicios favoritos', () => {
    it('Un entrenador guarda y quita sus favoritos en su perfil', async () => {
      const db = getDb('coachA');
      await assertSucceeds(db.collection('users').doc('coachA').set({ favoriteExerciseIds: ['ex1', 'ex2'] }, { merge: true }));
      await assertSucceeds(db.collection('users').doc('coachA').update({ favoriteExerciseIds: ['ex2'] }));
      await assertSucceeds(db.collection('users').doc('coachA').get());
    });

    it('El owner también guarda los suyos', async () => {
      await assertSucceeds(getDb('ownerA').collection('users').doc('ownerA').set({ favoriteExerciseIds: ['ex1'] }, { merge: true }));
    });

    it('Nadie toca los favoritos de otro entrenador', async () => {
      await assertFails(getDb('coachA2').collection('users').doc('coachA').set({ favoriteExerciseIds: ['ex9'] }, { merge: true }));
      await assertFails(getDb('clientA').collection('users').doc('coachA').set({ favoriteExerciseIds: ['ex9'] }, { merge: true }));
      await assertFails(getUnauthDb().collection('users').doc('coachA').set({ favoriteExerciseIds: ['ex9'] }, { merge: true }));
    });

    it('Guardar favoritos no sirve para cambiarse el rol ni la organización', async () => {
      const db = getDb('coachA');
      await assertFails(db.collection('users').doc('coachA').set({ favoriteExerciseIds: ['ex1'], role: 'owner' }, { merge: true }));
      await assertFails(db.collection('users').doc('coachA').set({ favoriteExerciseIds: ['ex1'], organizationId: 'orgB' }, { merge: true }));
    });

    it('Los favoritos tienen que ser una lista de tamaño razonable', async () => {
      const db = getDb('coachA');
      await assertFails(db.collection('users').doc('coachA').set({ favoriteExerciseIds: 'ex1' }, { merge: true }));
      const tooMany = Array.from({ length: 2001 }, (_, i) => `ex${i}`);
      await assertFails(db.collection('users').doc('coachA').set({ favoriteExerciseIds: tooMany }, { merge: true }));
    });
  });

  // ── C2: el owner inicial es el mismo email que OWNER_EMAILS (roles.js) ──
  describe('Owner inicial (C2)', () => {
    const ownerProfile = (uid, email) => ({ uid, email, role: 'owner', status: 'active', organizationId: 'julit', clientId: null });

    it('julengarcia97@gmail.com puede crear su perfil de owner y la organización julit', async () => {
      const db = testEnv.authenticatedContext('bootUid', { email: 'julengarcia97@gmail.com' }).firestore();
      await assertSucceeds(db.collection('users').doc('bootUid').set(ownerProfile('bootUid', 'julengarcia97@gmail.com')));
      await assertSucceeds(db.collection('organizations').doc('julit').set({ name: 'Julit' }));
    });

    it('El email antiguo (agarciah10@gmail.com) ya no puede hacerse owner', async () => {
      const db = testEnv.authenticatedContext('oldUid', { email: 'agarciah10@gmail.com' }).firestore();
      await assertFails(db.collection('users').doc('oldUid').set(ownerProfile('oldUid', 'agarciah10@gmail.com')));
      await assertFails(db.collection('organizations').doc('julit').set({ name: 'Julit' }));
    });

    it('Un usuario cualquiera no puede crearse un perfil de owner', async () => {
      const db = testEnv.authenticatedContext('randomUid', { email: 'random@test.com' }).firestore();
      await assertFails(db.collection('users').doc('randomUid').set(ownerProfile('randomUid', 'random@test.com')));
    });
  });
});
