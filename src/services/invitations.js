// Invitaciones de deportistas, sin Cloud Functions: escrituras directas en
// Firestore. La seguridad la ponen las reglas (firestore.rules, bloques
// client_invitations, users y clients): solo el entrenador de la ficha u
// owner crea invitaciones, cada una se usa una vez, caduca a los 7 días y
// un entrenador u owner nunca se convierte en cliente al aceptarla.
//
// El enlace lleva un token aleatorio. El documento client_invitations/{id}
// usa como id el SHA-256 de ese token: quien solo ve la base de datos no
// puede reconstruir el enlace.

import {
  collection, doc, query, where, getDocs, writeBatch, runTransaction,
  serverTimestamp, Timestamp
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';

const INVITE_DAYS = 7;

export async function hashToken(token) {
  const bytes = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function randomToken() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b).map(x => x.toString(16).padStart(2, '0')).join('');
}

/**
 * Crea una invitación para la ficha clientId y anula las pendientes que
 * tuviera. Devuelve { token, inviteId }.
 */
export async function createInvite({ orgId, clientId, email }) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Tienes que iniciar sesión.');
  if (!orgId || !clientId || !email) throw new Error('Faltan datos para crear la invitación (organización, ficha o email).');

  const token = randomToken();
  const inviteId = await hashToken(token);

  // Invitaciones pendientes anteriores de esta ficha: se anulan en el mismo
  // batch que crea la nueva.
  const pending = await getDocs(query(
    collection(db, 'client_invitations'),
    where('orgId', '==', orgId),
    where('clientId', '==', String(clientId)),
    where('status', '==', 'pending')
  ));

  const batch = writeBatch(db);
  pending.forEach(d => {
    batch.update(d.ref, { status: 'revoked', revokedAt: serverTimestamp() });
  });
  batch.set(doc(db, 'client_invitations', inviteId), {
    orgId,
    clientId: String(clientId),
    email,
    status: 'pending',
    invitedBy: uid,
    createdAt: serverTimestamp(),
    // Un minuto menos de 7 días: la regla exige expiresAt <= hora del
    // servidor + 7 días y el reloj del navegador puede ir algo adelantado.
    expiresAt: Timestamp.fromMillis(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000 - 60 * 1000)
  });
  await batch.commit();

  return { token, inviteId };
}

/**
 * Acepta la invitación del token con la cuenta que tiene la sesión: en una
 * sola transacción marca la invitación como aceptada, activa el perfil como
 * deportista y vincula la ficha.
 */
export async function acceptInvite(token) {
  const user = auth.currentUser;
  if (!user) throw new Error('Tienes que iniciar sesión.');
  if (!token) throw new Error('El enlace de invitación no es válido.');

  const inviteId = await hashToken(token);
  const inviteRef = doc(db, 'client_invitations', inviteId);
  const userRef = doc(db, 'users', user.uid);

  try {
    await runTransaction(db, async (t) => {
      const inviteSnap = await t.get(inviteRef);
      if (!inviteSnap.exists()) throw new Error('El enlace de invitación no es válido.');
      const invite = inviteSnap.data();

      if (invite.status === 'accepted') {
        throw new Error('Esta invitación ya se ha usado. Si ya tienes cuenta, inicia sesión.');
      }
      if (invite.status !== 'pending') {
        throw new Error('Esta invitación ya no es válida. Pide a tu entrenador un enlace nuevo.');
      }
      if (invite.expiresAt && invite.expiresAt.toMillis() < Date.now()) {
        throw new Error('La invitación ha caducado. Pide a tu entrenador un enlace nuevo.');
      }

      const userSnap = await t.get(userRef);
      const role = userSnap.exists() ? userSnap.data().role : null;
      if (role === 'owner' || role === 'coach') {
        throw new Error('Esta invitación es para la cuenta de un deportista, no para un entrenador.');
      }
      if (!userSnap.exists()) {
        throw new Error('Tu cuenta todavía no está lista. Recarga la página e inténtalo de nuevo.');
      }

      t.update(inviteRef, {
        status: 'accepted',
        acceptedBy: user.uid,
        acceptedAt: serverTimestamp()
      });
      t.update(userRef, {
        role: 'client',
        organizationId: invite.orgId,
        clientId: String(invite.clientId),
        status: 'active',
        inviteId,
        updatedAt: new Date().toISOString()
      });
      // Igual que al vincular a mano desde Gestión de Usuarios: la ficha
      // muestra el email de la cuenta y guarda el de contacto anterior para
      // devolverlo al desvincular.
      t.update(doc(db, 'clients', String(invite.clientId)), {
        linkedUserId: user.uid,
        email: user.email,
        emailBeforeLink: invite.email || '',
        updatedAt: new Date().toISOString()
      });
    });
  } catch (err) {
    if (err?.code === 'permission-denied') {
      throw new Error('No se ha podido aceptar la invitación. Pide a tu entrenador un enlace nuevo.');
    }
    if (err?.code === 'not-found') {
      throw new Error('La ficha de esta invitación ya no existe. Habla con tu entrenador.');
    }
    throw err;
  }
}
