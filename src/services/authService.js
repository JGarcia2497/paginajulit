import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  deleteUser
} from 'firebase/auth';
import { auth, db } from '../config/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { isOwnerEmail } from '../config/roles';
import { hashToken } from './invitations';

const googleProvider = new GoogleAuthProvider();

const NO_INVITE_MSG = 'No hay ninguna cuenta con este email. Las cuentas nuevas se crean desde el enlace de invitación que te envía tu entrenador.';
const BAD_INVITE_MSG = 'El enlace de invitación no es válido o ha caducado. Pide a tu entrenador un enlace nuevo.';

// Borra la cuenta de Firebase Auth recién creada cuando no se le puede crear
// perfil (sin invitación válida): así no quedan cuentas huérfanas que solo
// verían "esta cuenta ya no tiene acceso".
async function discardNewAccount(user) {
  try {
    await deleteUser(user);
  } catch (err) {
    console.error('No se pudo borrar la cuenta sin invitación:', err);
    await signOut(auth).catch(() => {});
  }
}

// Crea el perfil users/{uid} de una cuenta nueva de deportista. Solo se puede
// con una invitación pendiente y sin caducar: firestore.rules comprueba que
// inviteId apunta a una (ver isInitialClientRegistration). La invitación se
// acepta después en /invite, que vincula la ficha.
const createInvitedProfile = async (user, token, fullName = '') => {
  const inviteId = await hashToken(token);
  const now = new Date().toISOString();
  await setDoc(doc(db, 'users', user.uid), {
    uid: user.uid,
    email: user.email,
    fullName: fullName || user.displayName || '',
    role: 'client',
    organizationId: null,
    clientId: null,
    status: 'pending_assignment',
    inviteId,
    createdAt: now,
    updatedAt: now
  });
};

export const authService = {
  login: (email, password) => {
    return signInWithEmailAndPassword(auth, email, password);
  },

  /**
   * Entrar con Google. Si la cuenta ya tiene perfil (entrenador, owner o
   * deportista) entra sin más. Si es nueva, solo se crea cuando viene de una
   * invitación (token del enlace); si no, se borra y se avisa. El owner de
   * OWNER_EMAILS es la excepción: su perfil lo crea AuthProvider.
   */
  loginWithGoogle: async (token = null) => {
    const cred = await signInWithPopup(auth, googleProvider);
    const user = cred.user;
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists() || isOwnerEmail(user.email)) return cred;

    if (!token) {
      await discardNewAccount(user);
      throw new Error(NO_INVITE_MSG);
    }
    try {
      await createInvitedProfile(user, token);
    } catch (err) {
      console.error(err);
      await discardNewAccount(user);
      throw new Error(BAD_INVITE_MSG);
    }
    return cred;
  },

  register: async (email, password, fullName, token) => {
    if (!token) throw new Error(BAD_INVITE_MSG);
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    try {
      await createInvitedProfile(cred.user, token, fullName);
    } catch (err) {
      console.error(err);
      await discardNewAccount(cred.user);
      throw new Error(BAD_INVITE_MSG);
    }
    return cred;
  },

  logout: () => {
    return signOut(auth);
  },

  resetPassword: (email) => {
    return sendPasswordResetEmail(auth, email);
  },

  onAuthStateChanged: (callback) => {
    return onAuthStateChanged(auth, callback);
  },

  getCurrentUser: () => {
    return auth.currentUser;
  }
};
