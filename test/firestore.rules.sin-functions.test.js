// Reglas que sustituyen a las Cloud Functions (createInvite, consumeInvite,
// saveAssignmentFn, rescheduleAssignmentFn y saveResultFn): la web escribe
// directamente en Firestore y estas reglas hacen las comprobaciones que
// antes hacía el servidor.
//
// Requiere el emulador de Firestore en 127.0.0.1:8080:
//   npx firebase emulators:exec --only firestore --project julit-mock-project "npx vitest run"

import { readFileSync } from 'fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { describe, it, beforeAll, afterAll, beforeEach, expect } from 'vitest';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';

const { serverTimestamp } = firebase.firestore.FieldValue;
const { Timestamp } = firebase.firestore;

let testEnv;

const DAY = 24 * 60 * 60 * 1000;
const inDays = (d) => Timestamp.fromMillis(Date.now() + d * DAY);

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'julit-mock-project-sinfn',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const users = [
      { uid: 'ownerA', role: 'owner', organizationId: 'orgA', clientId: null, status: 'active' },
      { uid: 'coachA', role: 'coach', organizationId: 'orgA', clientId: null, status: 'active' },
      { uid: 'coachA2', role: 'coach', organizationId: 'orgA', clientId: null, status: 'active' },
      { uid: 'coachB', role: 'coach', organizationId: 'orgB', clientId: null, status: 'active' },
      { uid: 'clientA', role: 'client', organizationId: 'orgA', clientId: 'clientDocA', status: 'active' },
      // Recién registrados, pendientes de vincular (como los crea authService).
      { uid: 'newUser', role: 'client', organizationId: null, clientId: null, status: 'pending_assignment' },
      { uid: 'newUser2', role: 'client', organizationId: null, clientId: null, status: 'pending_assignment' },
    ];
    for (const u of users) {
      await db.collection('users').doc(u.uid).set({ ...u, email: `${u.uid}@test.com` });
    }
    await db.collection('clients').doc('clientDocA').set({ orgId: 'orgA', firstName: 'A', coachId: 'coachA', linkedUserId: 'clientA', email: 'clientA@test.com' });
    await db.collection('clients').doc('clientDocA2').set({ orgId: 'orgA', firstName: 'A2', coachId: 'coachA2' });
    await db.collection('clients').doc('clientDocNew').set({ orgId: 'orgA', firstName: 'Nuevo', coachId: 'coachA', email: 'contacto@test.com' });

    // Invitaciones ya creadas (el id es el hash del token; aquí da igual).
    const base = { orgId: 'orgA', clientId: 'clientDocNew', email: 'contacto@test.com', invitedBy: 'coachA', createdAt: Timestamp.now() };
    await db.collection('client_invitations').doc('invPending').set({ ...base, status: 'pending', expiresAt: inDays(7) });
    await db.collection('client_invitations').doc('invExpired').set({ ...base, status: 'pending', expiresAt: inDays(-1) });
    await db.collection('client_invitations').doc('invAccepted').set({ ...base, status: 'accepted', acceptedBy: 'someone', expiresAt: inDays(7) });
    await db.collection('client_invitations').doc('invOtherClient').set({ ...base, clientId: 'clientDocA2', status: 'pending', expiresAt: inDays(7) });

    await db.collection('workout_assignments').doc('asgA').set({ orgId: 'orgA', clientId: 'clientDocA', workoutId: 'w1', scheduledAt: '2026-12-10', status: 'pending', version: 1 });
    await db.collection('workout_assignments').doc('asgA2').set({ orgId: 'orgA', clientId: 'clientDocA2', workoutId: 'w1', scheduledAt: '2026-12-10', status: 'pending', version: 1 });
    await db.collection('workout_assignments').doc('asgDone').set({ orgId: 'orgA', clientId: 'clientDocA', workoutId: 'w1', scheduledAt: '2026-12-01', status: 'completed', version: 2 });
    await db.collection('workout_assignments').doc('asgCancelled').set({ orgId: 'orgA', clientId: 'clientDocA', workoutId: 'w1', scheduledAt: '2026-12-01', status: 'cancelled', version: 1 });
    await db.collection('workout_results').doc('resA').set({ orgId: 'orgA', clientId: 'clientDocA', assignmentId: 'asgDone', status: 'submitted', feedbackText: 'Bien hecho', version: 1 });
  });
});

const dbAs = (uid, email = `${uid}@test.com`) => testEnv.authenticatedContext(uid, { email }).firestore();

// Lo mismo que hace acceptInvite() en src/services/invitations.js.
function acceptTx(db, uid, email, inviteId, invite) {
  return db.runTransaction(async (t) => {
    const inviteRef = db.collection('client_invitations').doc(inviteId);
    await t.get(inviteRef);
    t.update(inviteRef, { status: 'accepted', acceptedBy: uid, acceptedAt: serverTimestamp() });
    t.update(db.collection('users').doc(uid), {
      role: 'client', organizationId: invite.orgId, clientId: invite.clientId,
      status: 'active', inviteId, updatedAt: 'now'
    });
    t.update(db.collection('clients').doc(invite.clientId), {
      linkedUserId: uid, email, emailBeforeLink: 'contacto@test.com', updatedAt: 'now'
    });
  });
}

const NEW_INVITE = { orgId: 'orgA', clientId: 'clientDocNew', email: 'contacto@test.com' };

describe('Invitaciones (sustituye a createInvite / consumeInvite)', () => {
  const newInvite = (uid, extra = {}) => ({
    ...NEW_INVITE, status: 'pending', invitedBy: uid, createdAt: serverTimestamp(), expiresAt: inDays(6.9), ...extra
  });

  it('El entrenador de la ficha crea una invitación', async () => {
    await assertSucceeds(dbAs('coachA').collection('client_invitations').doc('inv1').set(newInvite('coachA')));
  });

  it('El owner de la organización crea una invitación', async () => {
    await assertSucceeds(dbAs('ownerA').collection('client_invitations').doc('inv1').set(newInvite('ownerA')));
  });

  it('Un entrenador que no lleva la ficha, otra organización o un deportista no pueden crearla', async () => {
    await assertFails(dbAs('coachA2').collection('client_invitations').doc('inv1').set(newInvite('coachA2')));
    await assertFails(dbAs('coachB').collection('client_invitations').doc('inv1').set(newInvite('coachB')));
    await assertFails(dbAs('clientA').collection('client_invitations').doc('inv1').set(newInvite('clientA')));
    await assertFails(dbAs('newUser').collection('client_invitations').doc('inv1').set(newInvite('newUser')));
  });

  it('No se puede crear con más de 7 días de caducidad, ya aceptada o a nombre de otro', async () => {
    const db = dbAs('coachA');
    await assertFails(db.collection('client_invitations').doc('inv1').set(newInvite('coachA', { expiresAt: inDays(30) })));
    await assertFails(db.collection('client_invitations').doc('inv2').set(newInvite('coachA', { status: 'accepted' })));
    await assertFails(db.collection('client_invitations').doc('inv3').set(newInvite('ownerA')));
  });

  it('El entrenador lista las pendientes de su ficha y las anula', async () => {
    const db = dbAs('coachA');
    await assertSucceeds(db.collection('client_invitations')
      .where('orgId', '==', 'orgA').where('clientId', '==', 'clientDocNew').where('status', '==', 'pending').get());
    await assertSucceeds(db.collection('client_invitations').doc('invPending').update({ status: 'revoked', revokedAt: serverTimestamp() }));
  });

  it('Un deportista no lista ni anula invitaciones', async () => {
    const db = dbAs('newUser');
    await assertFails(db.collection('client_invitations').where('orgId', '==', 'orgA').get());
    await assertFails(db.collection('client_invitations').doc('invPending').update({ status: 'revoked', revokedAt: serverTimestamp() }));
  });

  it('Una cuenta nueva acepta la invitación: perfil activo y ficha vinculada a la vez', async () => {
    const db = dbAs('newUser', 'nuevo@test.com');
    await assertSucceeds(acceptTx(db, 'newUser', 'nuevo@test.com', 'invPending', NEW_INVITE));

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adb = ctx.firestore();
      const user = (await adb.collection('users').doc('newUser').get()).data();
      expect(user).toMatchObject({ role: 'client', organizationId: 'orgA', clientId: 'clientDocNew', status: 'active' });
      const ficha = (await adb.collection('clients').doc('clientDocNew').get()).data();
      expect(ficha.linkedUserId).toBe('newUser');
      const inv = (await adb.collection('client_invitations').doc('invPending').get()).data();
      expect(inv.status).toBe('accepted');
    });

    // Ya vinculado, ve su ficha.
    await assertSucceeds(db.collection('clients').doc('clientDocNew').get());
  });

  it('Una invitación solo se usa una vez', async () => {
    await assertSucceeds(acceptTx(dbAs('newUser', 'nuevo@test.com'), 'newUser', 'nuevo@test.com', 'invPending', NEW_INVITE));
    await assertFails(acceptTx(dbAs('newUser2', 'otro@test.com'), 'newUser2', 'otro@test.com', 'invPending', NEW_INVITE));
    await assertFails(acceptTx(dbAs('newUser2', 'otro@test.com'), 'newUser2', 'otro@test.com', 'invAccepted', NEW_INVITE));
  });

  it('Una invitación caducada no se puede aceptar', async () => {
    await assertFails(acceptTx(dbAs('newUser', 'nuevo@test.com'), 'newUser', 'nuevo@test.com', 'invExpired', NEW_INVITE));
  });

  it('Un entrenador u owner no se convierte en cliente al aceptarla', async () => {
    await assertFails(acceptTx(dbAs('coachA'), 'coachA', 'coachA@test.com', 'invPending', NEW_INVITE));
    await assertFails(acceptTx(dbAs('ownerA'), 'ownerA', 'ownerA@test.com', 'invPending', NEW_INVITE));
  });

  it('No se puede aceptar a medias (solo perfil, solo ficha o solo invitación)', async () => {
    const db = dbAs('newUser', 'nuevo@test.com');
    await assertFails(db.collection('users').doc('newUser').update({
      role: 'client', organizationId: 'orgA', clientId: 'clientDocNew', status: 'active', inviteId: 'invPending'
    }));
    await assertFails(db.collection('clients').doc('clientDocNew').update({ linkedUserId: 'newUser', email: 'nuevo@test.com' }));
    await assertFails(db.collection('client_invitations').doc('invPending').update({
      status: 'accepted', acceptedBy: 'newUser', acceptedAt: serverTimestamp()
    }));
  });

  it('Con una invitación no se puede vincular otra ficha ni otra organización', async () => {
    const db = dbAs('newUser', 'nuevo@test.com');
    // La invitación es de clientDocNew, pero intenta quedarse con clientDocA2.
    await assertFails(acceptTx(db, 'newUser', 'nuevo@test.com', 'invPending', { ...NEW_INVITE, clientId: 'clientDocA2' }));
    await assertFails(acceptTx(db, 'newUser', 'nuevo@test.com', 'invPending', { ...NEW_INVITE, orgId: 'orgB' }));
  });

  it('Al aceptar no se puede poner un email distinto al de la cuenta', async () => {
    await assertFails(acceptTx(dbAs('newUser', 'nuevo@test.com'), 'newUser', 'falso@test.com', 'invPending', NEW_INVITE));
  });
});

describe('Cuentas nuevas solo con invitación', () => {
  // Lo mismo que crea authService (createInvitedProfile) al registrarse o
  // entrar con Google desde un enlace de invitación.
  const profile = (uid, email, extra = {}) => ({
    uid, email, fullName: '', role: 'client', organizationId: null, clientId: null,
    status: 'pending_assignment', inviteId: 'invPending', createdAt: 'now', updatedAt: 'now', ...extra
  });

  it('Con una invitación pendiente se crea el perfil pendiente de aceptar', async () => {
    await assertSucceeds(dbAs('fresh', 'fresh@test.com').collection('users').doc('fresh').set(profile('fresh', 'fresh@test.com')));
  });

  it('Sin invitación no se puede crear perfil', async () => {
    const { inviteId: _omit, ...sinInvite } = profile('fresh', 'fresh@test.com');
    await assertFails(dbAs('fresh', 'fresh@test.com').collection('users').doc('fresh').set(sinInvite));
    await assertFails(dbAs('fresh', 'fresh@test.com').collection('users').doc('fresh').set(profile('fresh', 'fresh@test.com', { inviteId: null })));
    await assertFails(dbAs('fresh', 'fresh@test.com').collection('users').doc('fresh').set(profile('fresh', 'fresh@test.com', { inviteId: 'noExiste' })));
  });

  it('Con una invitación caducada, aceptada o anulada no se puede crear perfil', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().collection('client_invitations').doc('invRevoked').set({
        orgId: 'orgA', clientId: 'clientDocNew', email: 'x@test.com', invitedBy: 'coachA', status: 'revoked', expiresAt: inDays(7)
      });
    });
    const db = dbAs('fresh', 'fresh@test.com');
    for (const inviteId of ['invExpired', 'invAccepted', 'invRevoked']) {
      await assertFails(db.collection('users').doc('fresh').set(profile('fresh', 'fresh@test.com', { inviteId })));
    }
  });

  it('Aunque haya invitación, el perfil nuevo no puede ser de entrenador, activo ni de otra cuenta', async () => {
    const db = dbAs('fresh', 'fresh@test.com');
    await assertFails(db.collection('users').doc('fresh').set(profile('fresh', 'fresh@test.com', { role: 'coach' })));
    await assertFails(db.collection('users').doc('fresh').set(profile('fresh', 'fresh@test.com', { status: 'active' })));
    await assertFails(db.collection('users').doc('fresh').set(profile('fresh', 'fresh@test.com', { organizationId: 'orgA', clientId: 'clientDocNew' })));
    await assertFails(db.collection('users').doc('fresh').set(profile('fresh', 'otro@test.com')));
    await assertFails(db.collection('users').doc('otraCuenta').set(profile('otraCuenta', 'fresh@test.com')));
    await assertFails(db.collection('users').doc('fresh').set(profile('fresh', 'fresh@test.com', { extra: true })));
  });

  it('Registro completo: perfil con invitación y después aceptarla', async () => {
    const db = dbAs('fresh', 'fresh@test.com');
    await assertSucceeds(db.collection('users').doc('fresh').set(profile('fresh', 'fresh@test.com')));
    await assertSucceeds(acceptTx(db, 'fresh', 'fresh@test.com', 'invPending', NEW_INVITE));
  });

  it('El owner inicial sigue pudiendo crear su perfil sin invitación', async () => {
    const db = dbAs('bootUid', 'julengarcia97@gmail.com');
    await assertSucceeds(db.collection('users').doc('bootUid').set({
      uid: 'bootUid', email: 'julengarcia97@gmail.com', role: 'owner', status: 'active', organizationId: 'julit', clientId: null
    }));
  });

  it('Un entrenador u owner que ya existe sigue leyendo su perfil (entrar con Google)', async () => {
    await assertSucceeds(dbAs('coachA').collection('users').doc('coachA').get());
    await assertSucceeds(dbAs('ownerA').collection('users').doc('ownerA').get());
    // Y una cuenta nueva puede comprobar que aún no tiene perfil.
    await assertSucceeds(dbAs('fresh', 'fresh@test.com').collection('users').doc('fresh').get());
  });
});

describe('Asignaciones (sustituye a saveAssignmentFn / rescheduleAssignmentFn)', () => {
  const asg = (orgId) => ({ orgId, clientId: 'clientDocA', workoutId: 'w1', scheduledAt: '2026-12-20', status: 'pending', version: 1 });

  it('Un entrenador u owner asigna en su organización, con auditoría en la misma transacción', async () => {
    for (const uid of ['coachA', 'ownerA']) {
      const db = dbAs(uid);
      await assertSucceeds(db.runTransaction(async (t) => {
        const ref = db.collection('workout_assignments').doc(`new-${uid}`);
        await t.get(ref);
        t.set(ref, asg('orgA'));
        t.set(db.collection('audit_logs').doc(), { orgId: 'orgA', action: 'WORKOUT_ASSIGNED', actorId: uid, createdAt: serverTimestamp() });
      }));
    }
  });

  it('No se asigna en otra organización ni siendo deportista', async () => {
    await assertFails(dbAs('coachB').collection('workout_assignments').doc('x').set(asg('orgA')));
    await assertFails(dbAs('coachA').collection('workout_assignments').doc('x').set(asg('orgB')));
    await assertFails(dbAs('clientA').collection('workout_assignments').doc('x').set(asg('orgA')));
  });

  it('El entrenador reprograma; otra organización y el deportista no', async () => {
    await assertSucceeds(dbAs('coachA').collection('workout_assignments').doc('asgA').update({ scheduledAt: '2026-12-11', version: 2 }));
    await assertFails(dbAs('coachB').collection('workout_assignments').doc('asgA').update({ scheduledAt: '2026-12-12' }));
    await assertFails(dbAs('clientA').collection('workout_assignments').doc('asgA').update({ scheduledAt: '2026-12-12' }));
  });

  it('El entrenador no puede mover una asignación a otra organización', async () => {
    await assertFails(dbAs('coachA').collection('workout_assignments').doc('asgA').update({ orgId: 'orgB' }));
  });
});

describe('Resultados (sustituye a saveResultFn)', () => {
  const result = (extra = {}) => ({
    orgId: 'orgA', clientId: 'clientDocA', assignmentId: 'asgA', workoutAssignmentId: 'asgA', status: 'submitted', version: 1, ...extra
  });

  // Lo mismo que hace saveResultTx() en src/services/domainWrites.js.
  function saveResultTx(db, resultId, data, assignmentId, newStatus) {
    return db.runTransaction(async (t) => {
      const aRef = db.collection('workout_assignments').doc(assignmentId);
      const rRef = db.collection('workout_results').doc(resultId);
      await t.get(aRef);
      await t.get(rRef);
      t.set(rRef, data);
      const upd = { lastResultId: resultId, updatedAt: 'now' };
      if (newStatus) upd.status = newStatus;
      t.update(aRef, upd);
      t.set(db.collection('audit_logs').doc(), { orgId: 'orgA', action: 'WORKOUT_RESULT_LOGGED', actorId: 'clientA', createdAt: serverTimestamp() });
    });
  }

  it('El deportista completa su sesión: resultado + asignación completada + auditoría', async () => {
    await assertSucceeds(saveResultTx(dbAs('clientA'), 'r1', result(), 'asgA', 'completed'));
  });

  it('El deportista guarda un borrador: la asignación pasa a en curso', async () => {
    await assertSucceeds(saveResultTx(dbAs('clientA'), 'r1', result({ status: 'draft' }), 'asgA', 'in_progress'));
  });

  it('El deportista no marca la sesión como completada sin guardar su resultado', async () => {
    await assertFails(dbAs('clientA').collection('workout_assignments').doc('asgA').update({ status: 'completed' }));
    await assertFails(dbAs('clientA').collection('workout_assignments').doc('asgA').update({ status: 'completed', lastResultId: 'noExiste' }));
  });

  it('El deportista no guarda resultados de otro deportista ni de una sesión ajena', async () => {
    const db = dbAs('clientA');
    await assertFails(db.collection('workout_results').doc('r2').set(result({ clientId: 'clientDocA2' })));
    await assertFails(db.collection('workout_results').doc('r3').set(result({ assignmentId: 'asgA2', workoutAssignmentId: 'asgA2' })));
    await assertFails(saveResultTx(db, 'r4', result({ assignmentId: 'asgA2' }), 'asgA2', 'completed'));
  });

  it('El deportista no puede reabrir una sesión completada ni completar una cancelada', async () => {
    await assertFails(saveResultTx(dbAs('clientA'), 'r1', result({ assignmentId: 'asgDone', status: 'draft' }), 'asgDone', 'in_progress'));
    await assertFails(saveResultTx(dbAs('clientA'), 'r1', result({ assignmentId: 'asgCancelled' }), 'asgCancelled', 'completed'));
  });

  it('El deportista edita su resultado pero no el feedback del entrenador', async () => {
    const db = dbAs('clientA');
    await assertSucceeds(db.collection('workout_results').doc('resA').update({ feedbackNotes: 'Corregido', version: 2 }));
    await assertFails(db.collection('workout_results').doc('resA').update({ feedbackText: 'Me pongo un 10' }));
    await assertFails(db.collection('workout_results').doc('resA').update({ clientId: 'clientDocA2' }));
  });

  it('El deportista registra una sesión libre (sin asignación)', async () => {
    await assertSucceeds(dbAs('clientA').collection('workout_results').doc('libre').set({
      orgId: 'orgA', clientId: 'clientDocA', assignmentId: null, workoutAssignmentId: null, status: 'submitted', freeSessionTitle: 'Correr'
    }));
  });

  it('Un deportista sin vincular no guarda resultados', async () => {
    await assertFails(dbAs('newUser').collection('workout_results').doc('x').set(result({ clientId: null })));
  });

  it('Leer un resultado o asignación que no existe (para crearlo) está permitido', async () => {
    await assertSucceeds(dbAs('clientA').collection('workout_results').doc('nuevo').get());
    await assertSucceeds(dbAs('clientA').collection('workout_assignments').doc('nuevo').get());
  });
});

describe('Molestias y revisión del entrenador (parte 2)', () => {
  const base = { orgId: 'orgA', clientId: 'clientDocA', assignmentId: 'asgA', workoutAssignmentId: 'asgA', status: 'submitted', version: 1 };
  const molestia = { discomfortReported: true, discomfortArea: 'rodilla', discomfortSide: 'left', discomfortIntensity: 6 };
  const sinMolestia = { discomfortReported: false, discomfortArea: null, discomfortSide: null, discomfortIntensity: null };

  it('El deportista guarda su resultado con o sin molestia', async () => {
    const db = dbAs('clientA');
    await assertSucceeds(db.collection('workout_results').doc('m1').set({ ...base, ...molestia }));
    await assertSucceeds(db.collection('workout_results').doc('m2').set({ ...base, ...sinMolestia }));
    // Resultados antiguos, sin los campos.
    await assertSucceeds(db.collection('workout_results').doc('m3').set(base));
  });

  it('Molestia incompleta o con valores fuera de rango: rechazada', async () => {
    const db = dbAs('clientA');
    const malos = [
      { ...molestia, discomfortArea: 'pie' },
      { ...molestia, discomfortSide: 'centro' },
      { ...molestia, discomfortIntensity: 0 },
      { ...molestia, discomfortIntensity: 11 },
      { ...molestia, discomfortIntensity: 5.5 },
      { ...molestia, discomfortIntensity: '6' },
      { ...molestia, discomfortSide: null },
      { ...sinMolestia, discomfortArea: 'rodilla' },
      { ...molestia, discomfortReported: 'si' },
    ];
    for (const [i, extra] of malos.entries()) {
      await assertFails(db.collection('workout_results').doc(`bad${i}`).set({ ...base, ...extra }));
    }
  });

  it('El deportista edita su molestia en su resultado', async () => {
    const db = dbAs('clientA');
    await assertSucceeds(db.collection('workout_results').doc('resA').update({ ...molestia }));
    await assertSucceeds(db.collection('workout_results').doc('resA').update({ ...sinMolestia }));
    await assertFails(db.collection('workout_results').doc('resA').update({ discomfortReported: true }));
  });

  it('El deportista no puede marcarse como revisado, ni al crear ni al editar', async () => {
    const db = dbAs('clientA');
    await assertFails(db.collection('workout_results').doc('r1').set({ ...base, reviewedAt: serverTimestamp(), reviewedBy: 'clientA' }));
    await assertFails(db.collection('workout_results').doc('r2').set({ ...base, reviewedAt: serverTimestamp(), reviewedBy: 'coachA' }));
    await assertFails(db.collection('workout_results').doc('r3').set({ ...base, feedbackText: 'Me lo pongo yo' }));
    await assertFails(db.collection('workout_results').doc('resA').update({ reviewedAt: serverTimestamp(), reviewedBy: 'clientA' }));
    await assertFails(db.collection('workout_results').doc('resA').update({ reviewedByName: 'Yo' }));
  });

  it('El entrenador marca como revisado (con feedback o sin él), a su nombre y con la hora del servidor', async () => {
    const db = dbAs('coachA');
    await assertSucceeds(db.collection('workout_results').doc('resA').update({
      feedbackText: 'Muy bien', reviewedAt: serverTimestamp(), reviewedBy: 'coachA', reviewedByName: 'Coach A'
    }));
    await assertSucceeds(dbAs('ownerA').collection('workout_results').doc('resA').update({
      reviewedAt: serverTimestamp(), reviewedBy: 'ownerA', reviewedByName: 'Owner'
    }));
  });

  it('El entrenador no firma la revisión a nombre de otro ni con otra fecha', async () => {
    const db = dbAs('coachA');
    await assertFails(db.collection('workout_results').doc('resA').update({ reviewedAt: serverTimestamp(), reviewedBy: 'ownerA' }));
    await assertFails(db.collection('workout_results').doc('resA').update({ reviewedAt: Timestamp.fromMillis(0), reviewedBy: 'coachA' }));
    await assertFails(db.collection('workout_results').doc('resA').update({ reviewedAt: serverTimestamp() }));
    // Otra organización, tampoco.
    await assertFails(dbAs('coachB').collection('workout_results').doc('resA').update({ reviewedAt: serverTimestamp(), reviewedBy: 'coachB' }));
  });

  it('Tras la revisión, el deportista sigue guardando su resultado si no toca la marca', async () => {
    await assertSucceeds(dbAs('coachA').collection('workout_results').doc('resA').update({
      reviewedAt: serverTimestamp(), reviewedBy: 'coachA', reviewedByName: 'Coach A'
    }));
    const db = dbAs('clientA');
    await assertSucceeds(db.collection('workout_results').doc('resA').update({ feedbackNotes: 'Añado algo', version: 3 }));
    await assertFails(db.collection('workout_results').doc('resA').update({ reviewedAt: null, reviewedBy: null }));
  });

  it('El entrenador puede quitar la marca de revisado', async () => {
    const db = dbAs('coachA');
    await assertSucceeds(db.collection('workout_results').doc('resA').update({ reviewedAt: serverTimestamp(), reviewedBy: 'coachA' }));
    await assertSucceeds(db.collection('workout_results').doc('resA').update({ reviewedAt: null, reviewedBy: null }));
  });
});

describe('Bienestar de la sesión (fase 14)', () => {
  const base = { orgId: 'orgA', clientId: 'clientDocA', assignmentId: 'asgA', workoutAssignmentId: 'asgA', status: 'submitted', version: 1 };

  it('el deportista lo guarda de 1 a 5, o vacío si se la salta', async () => {
    const db = dbAs('clientA');
    for (const [i, wellbeing] of [1, 3, 5, null].entries()) {
      await assertSucceeds(db.collection('workout_results').doc(`w${i}`).set({ ...base, wellbeing }));
    }
    await assertSucceeds(db.collection('workout_results').doc('libreW').set({ orgId: 'orgA', clientId: 'clientDocA', status: 'submitted', freeSessionTitle: 'Bici', wellbeing: 4 }));
    await assertSucceeds(db.collection('workout_results').doc('resA').update({ wellbeing: 2 }));
  });

  it('ningún otro valor vale, ni al crear ni al actualizar', async () => {
    const db = dbAs('clientA');
    for (const [i, wellbeing] of [0, 6, 2.5, '4', true, [3]].entries()) {
      await assertFails(db.collection('workout_results').doc(`x${i}`).set({ ...base, wellbeing }));
      await assertFails(db.collection('workout_results').doc('resA').update({ wellbeing }));
    }
  });
});

describe('Sesiones con test (fase 14)', () => {
  const base = { orgId: 'orgA', clientId: 'clientDocA', assignmentId: 'asgA', workoutAssignmentId: 'asgA', status: 'submitted', version: 1 };
  it('hasTest solo admite sí o no, y el deportista encuentra las suyas', async () => {
    const db = dbAs('clientA');
    await assertSucceeds(db.collection('workout_results').doc('t1').set({ ...base, hasTest: true }));
    await assertFails(db.collection('workout_results').doc('t2').set({ ...base, hasTest: 'si' }));
    await assertFails(db.collection('workout_results').doc('resA').update({ hasTest: 1 }));
    const tests = (clientId) => db.collection('workout_results').where('orgId', '==', 'orgA').where('clientId', '==', clientId).where('hasTest', '==', true).get();
    await assertSucceeds(tests('clientDocA'));
    await assertFails(tests('clientDocA2'));
  });
});

describe('Registro de auditoría', () => {
  it('Cada uno solo añade entradas suyas y de su organización', async () => {
    await assertSucceeds(dbAs('coachA').collection('audit_logs').doc('l1').set({ orgId: 'orgA', actorId: 'coachA', action: 'x' }));
    await assertFails(dbAs('coachA').collection('audit_logs').doc('l2').set({ orgId: 'orgA', actorId: 'ownerA', action: 'x' }));
    await assertFails(dbAs('coachA').collection('audit_logs').doc('l3').set({ orgId: 'orgB', actorId: 'coachA', action: 'x' }));
    await assertFails(dbAs('newUser').collection('audit_logs').doc('l4').set({ orgId: null, actorId: 'newUser', action: 'x' }));
  });

  it('Nadie las cambia ni las borra; solo el owner las lee', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().collection('audit_logs').doc('l1').set({ orgId: 'orgA', actorId: 'coachA', action: 'x' });
    });
    await assertFails(dbAs('coachA').collection('audit_logs').doc('l1').update({ action: 'y' }));
    await assertFails(dbAs('ownerA').collection('audit_logs').doc('l1').delete());
    await assertFails(dbAs('coachA').collection('audit_logs').doc('l1').get());
    await assertSucceeds(dbAs('ownerA').collection('audit_logs').doc('l1').get());
  });
});

describe('Cancelar sesiones (parte 1)', () => {
  it('El entrenador cancela una sesión y la reactiva', async () => {
    const db = dbAs('coachA');
    await assertSucceeds(db.collection('workout_assignments').doc('asgA').update({
      status: 'cancelled', statusBeforeCancel: 'pending', cancelReason: 'Partido', cancelledAt: 'now', cancelledBy: 'coachA', version: 2
    }));
    await assertSucceeds(db.collection('workout_assignments').doc('asgA').update({ status: 'pending', version: 3 }));
  });

  it('El deportista no puede cancelar ni reactivar sus sesiones', async () => {
    const db = dbAs('clientA');
    await assertFails(db.collection('workout_assignments').doc('asgA').update({ status: 'cancelled', updatedAt: 'now' }));
    await assertFails(db.collection('workout_assignments').doc('asgCancelled').update({ status: 'pending', updatedAt: 'now' }));
  });
});

describe('Borrar sesiones (fase 13)', () => {
  // Lo mismo que hace deleteAssignmentTx() en src/services/domainWrites.js.
  const deleteTx = (uid, id) => {
    const db = dbAs(uid);
    return db.runTransaction(async (t) => {
      const ref = db.collection('workout_assignments').doc(id);
      const current = (await t.get(ref)).data();
      t.delete(ref);
      t.set(db.collection('audit_logs').doc(), {
        orgId: 'orgA', actorId: uid, createdAt: serverTimestamp(), action: 'WORKOUT_ASSIGNMENT_DELETED',
        entityId: id, entityType: 'workout_assignment',
        details: { clientId: current.clientId, workoutId: current.workoutId, title: null, date: current.scheduledAt }
      });
    });
  };

  it('El entrenador y el owner de la organización borran una sesión y queda en la auditoría', async () => {
    await assertSucceeds(deleteTx('coachA', 'asgA'));
    await assertSucceeds(deleteTx('ownerA', 'asgCancelled'));
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      expect((await ctx.firestore().collection('workout_assignments').doc('asgA').get()).exists).toBe(false);
      expect((await ctx.firestore().collection('audit_logs').where('action', '==', 'WORKOUT_ASSIGNMENT_DELETED').get()).size).toBe(2);
    });
  });

  it('El deportista no puede borrar sus sesiones', async () => {
    await assertFails(dbAs('clientA').collection('workout_assignments').doc('asgA').delete());
    await assertFails(dbAs('clientA').collection('workout_assignments').doc('asgCancelled').delete());
  });

  it('Un entrenador de otra organización no puede borrarla', async () => {
    await assertFails(dbAs('coachB').collection('workout_assignments').doc('asgA').delete());
  });
});

describe('Festivos (parte 2)', () => {
  const holiday = (extra = {}) => ({ orgId: 'orgA', date: '2026-12-25', name: 'Navidad', type: 'nacional', tentative: false, updatedAt: 'now', updatedBy: 'coachA', ...extra });

  it('El entrenador y el owner crean, editan y borran festivos de su organización', async () => {
    await assertSucceeds(dbAs('coachA').collection('holidays').doc('orgA_2026-12-25').set(holiday()));
    await assertSucceeds(dbAs('ownerA').collection('holidays').doc('orgA_2026-12-25').update({ name: 'Navidad (25 dic)', tentative: true }));
    await assertSucceeds(dbAs('coachA').collection('holidays').doc('orgA_2026-12-25').delete());
  });

  it('Lo lee cualquiera de la organización, también el deportista; los de fuera no', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().collection('holidays').doc('orgA_2026-12-25').set(holiday());
    });
    await assertSucceeds(dbAs('clientA').collection('holidays').where('orgId', '==', 'orgA').get());
    await assertSucceeds(dbAs('coachA').collection('holidays').doc('orgA_2026-12-25').get());
    await assertFails(dbAs('coachB').collection('holidays').doc('orgA_2026-12-25').get());
  });

  it('El deportista y otras organizaciones no pueden escribir', async () => {
    await assertFails(dbAs('clientA').collection('holidays').doc('orgA_2026-12-25').set(holiday()));
    await assertFails(dbAs('coachB').collection('holidays').doc('orgA_2026-12-25').set(holiday()));
  });

  it('Se rechazan datos no válidos', async () => {
    const db = dbAs('coachA');
    await assertFails(db.collection('holidays').doc('orgA_2026-12-24').set(holiday()));                 // id ≠ fecha
    await assertFails(db.collection('holidays').doc('orgA_2026-12-25').set(holiday({ type: 'regional' })));
    await assertFails(db.collection('holidays').doc('orgA_2026-12-25').set(holiday({ name: '' })));
    await assertFails(db.collection('holidays').doc('orgA_2026-12-25').set(holiday({ tentative: 'no' })));
    await assertFails(db.collection('holidays').doc('orgA_25-12-2026').set(holiday({ date: '25-12-2026' })));
    await assertFails(db.collection('holidays').doc('orgA_2026-12-25').set(holiday({ color: 'red' })));
  });
});

describe('Asignaciones de equipo (team_assignments)', () => {
  const team = (extra = {}) => ({ id: 't1', orgId: 'orgA', groupId: 'g1', kind: 'session', status: 'active', sessions: { s0: { workoutId: 'w', date: '2026-12-30', snap: 'w0', rev: 1, snapRev: 1 } }, snaps: {}, excluded: {}, ...extra });
  const seed = () => testEnv.withSecurityRulesDisabled(async (ctx) => { await ctx.firestore().collection('team_assignments').doc('t1').set(team()); });

  it('Entrenador y owner las crean, leen, cambian y borran en su organización', async () => {
    await assertSucceeds(dbAs('coachA').collection('team_assignments').doc('t1').set(team()));
    await assertSucceeds(dbAs('ownerA').collection('team_assignments').where('orgId', '==', 'orgA').get());
    await assertSucceeds(dbAs('coachA').collection('team_assignments').doc('no-existe').get());
    await assertSucceeds(dbAs('ownerA').collection('team_assignments').doc('t1').update({ 'sessions.s0.date': '2026-12-31', 'excluded.s0': ['c1'] }));
    await assertSucceeds(dbAs('coachA').collection('team_assignments').doc('t1').delete());
  });

  it('El deportista no las lee ni las escribe', async () => {
    await seed();
    const db = dbAs('clientA');
    await assertFails(db.collection('team_assignments').doc('t1').get());
    await assertFails(db.collection('team_assignments').where('orgId', '==', 'orgA').get());
    await assertFails(db.collection('team_assignments').doc('t2').set(team({ id: 't2' })));
    await assertFails(db.collection('team_assignments').doc('t1').update({ status: 'cancelled' }));
    await assertFails(db.collection('team_assignments').doc('t1').delete());
  });

  it('Otra organización no las ve ni las toca, y no se cambian de organización ni de grupo', async () => {
    await seed();
    await assertFails(dbAs('coachB').collection('team_assignments').doc('t1').get());
    await assertFails(dbAs('ownerB').collection('team_assignments').doc('t1').update({ status: 'cancelled' }));
    await assertFails(dbAs('coachB').collection('team_assignments').doc('t3').set(team({ id: 't3' })));
    await assertFails(dbAs('coachA').collection('team_assignments').doc('t1').update({ orgId: 'orgB' }));
    await assertFails(dbAs('coachA').collection('team_assignments').doc('t1').update({ groupId: 'g2' }));
  });

  it('Las copias siguen siendo de quien son: el deportista no puede cambiar las marcas de equipo de la suya', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().collection('workout_assignments').doc('ta_t1_clientDocA_s0').set({ orgId: 'orgA', clientId: 'clientDocA', status: 'pending', teamAssignmentId: 't1', teamSessionId: 's0', teamRev: 1 });
    });
    const db = dbAs('clientA');
    await assertSucceeds(db.collection('workout_assignments').doc('ta_t1_clientDocA_s0').get());
    await assertFails(db.collection('workout_assignments').doc('ta_t1_clientDocA_s0').update({ teamChanged: 'edited' }));
  });
});
