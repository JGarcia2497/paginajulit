import { useState, useRef } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, updateProfile } from 'firebase/auth';
import { Camera, KeyRound } from 'lucide-react';
import { db, auth } from '../../config/firebase';
import { useAuth } from '../../contexts/AuthProvider';
import { toast } from '../../utils/toast';
import { fileToSquareDataUrl } from '../../utils/imageResize';
import { THEME_OPTIONS } from '../../utils/theme';
import { useTheme } from '../../hooks/useTheme';
import SegmentedControl from '../ui/SegmentedControl';

const PASSWORD_ERRORS = {
  'auth/wrong-password': 'La contraseña actual no es correcta.',
  'auth/invalid-credential': 'La contraseña actual no es correcta.',
  'auth/weak-password': 'La contraseña nueva es demasiado débil (mínimo 6 caracteres).',
  'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos y vuelve a probar.',
};

/* Mi perfil: nombre y foto (en users/{uid}) y contraseña (Firebase Auth).
   Las reglas dejan a cada uno cambiar su nombre y su foto, nunca su rol. */
export default function ProfileSettings() {
  const { currentUser, userProfile } = useAuth();
  const uid = currentUser?.uid;
  const { pref: themePref, setPref: setThemePref } = useTheme();

  const [fullName, setFullName] = useState(userProfile?.fullName || '');
  const [savingName, setSavingName] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const fileRef = useRef(null);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwError, setPwError] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const providers = (currentUser?.providerData || []).map(p => p.providerId);
  const hasPassword = providers.includes('password');

  async function saveProfile(fields) {
    await updateDoc(doc(db, 'users', uid), { ...fields, updatedAt: new Date().toISOString() });
  }

  async function handleSaveName(e) {
    e.preventDefault();
    const name = fullName.trim();
    if (!name) { toast.error('Escribe tu nombre.'); return; }
    setSavingName(true);
    try {
      await saveProfile({ fullName: name });
      if (auth.currentUser) await updateProfile(auth.currentUser, { displayName: name }).catch(() => {});
      toast.success('Nombre guardado');
    } catch (err) {
      console.error(err);
      toast.error('No se pudo guardar el nombre.');
    } finally {
      setSavingName(false);
    }
  }

  async function handlePhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSavingPhoto(true);
    try {
      const dataUrl = await fileToSquareDataUrl(file);
      await saveProfile({ photoDataUrl: dataUrl });
      toast.success('Foto actualizada');
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'No se pudo guardar la foto.');
    } finally {
      setSavingPhoto(false);
    }
  }

  async function handleRemovePhoto() {
    setSavingPhoto(true);
    try {
      await saveProfile({ photoDataUrl: null });
      toast.success('Foto quitada');
    } catch (err) {
      console.error(err);
      toast.error('No se pudo quitar la foto.');
    } finally {
      setSavingPhoto(false);
    }
  }

  async function handlePassword(e) {
    e.preventDefault();
    setPwError('');
    if (newPw.length < 6) { setPwError('La contraseña nueva debe tener al menos 6 caracteres.'); return; }
    if (newPw !== confirmPw) { setPwError('Las dos contraseñas nuevas no coinciden.'); return; }
    setSavingPw(true);
    try {
      const user = auth.currentUser;
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPw));
      await updatePassword(user, newPw);
      setCurrentPw(''); setNewPw(''); setConfirmPw('');
      toast.success('Contraseña cambiada');
    } catch (err) {
      console.error(err);
      setPwError(PASSWORD_ERRORS[err.code] || 'No se pudo cambiar la contraseña.');
    } finally {
      setSavingPw(false);
    }
  }

  const initial = (userProfile?.fullName || userProfile?.email || '?').trim().charAt(0).toUpperCase();

  return (
    <div className="settings__panel">
      <p className="settings__panel-help">{userProfile?.email}</p>

      {/* Foto */}
      <div className="settings__card">
        <h3 className="settings__card-title">Foto</h3>
        <div className="settings__photo-row">
          {userProfile?.photoDataUrl
            ? <img className="settings__photo" src={userProfile.photoDataUrl} alt="Tu foto de perfil" width="72" height="72" />
            : <span className="settings__photo settings__photo--initial" aria-hidden="true">{initial}</span>}
          <div className="settings__photo-actions">
            <input ref={fileRef} type="file" accept="image/*" onChange={handlePhoto} hidden />
            <button type="button" className="el__btn el__btn--ghost" onClick={() => fileRef.current?.click()} disabled={savingPhoto}>
              <Camera size={16} strokeWidth={1.75} aria-hidden="true" />
              {savingPhoto ? 'Guardando…' : (userProfile?.photoDataUrl ? 'Cambiar foto' : 'Subir foto')}
            </button>
            {userProfile?.photoDataUrl && (
              <button type="button" className="el__btn el__btn--ghost" onClick={handleRemovePhoto} disabled={savingPhoto}>
                Quitar
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Nombre */}
      <div className="settings__card">
        <h3 className="settings__card-title">Apariencia</h3>
        <p className="settings__panel-help">Tema de la vista del entrenador. Automático sigue el del dispositivo. El portal del deportista y los PDF siempre son claros.</p>
        <SegmentedControl ariaLabel="Tema" value={themePref} onChange={setThemePref} options={THEME_OPTIONS} />
      </div>

      <form className="settings__card" onSubmit={handleSaveName}>
        <h3 className="settings__card-title">Nombre</h3>
        <div className="el__field">
          <label className="el__label" htmlFor="profile-name">Nombre y apellidos</label>
          <input
            id="profile-name"
            className="el__input"
            value={fullName}
            onChange={e => setFullName(e.target.value)}
            autoComplete="name"
            maxLength={80}
          />
        </div>
        <div className="settings__card-actions">
          <button type="submit" className="el__btn el__btn--primary" disabled={savingName || fullName.trim() === (userProfile?.fullName || '')}>
            {savingName ? 'Guardando…' : 'Guardar nombre'}
          </button>
        </div>
      </form>

      {/* Contraseña */}
      <form className="settings__card" onSubmit={handlePassword}>
        <h3 className="settings__card-title"><KeyRound size={16} strokeWidth={1.75} aria-hidden="true" /> Contraseña</h3>
        {!hasPassword ? (
          <p className="settings__panel-help">Entras con Google: la contraseña se cambia en tu cuenta de Google, no aquí.</p>
        ) : (
          <>
            <div className="el__field">
              <label className="el__label" htmlFor="pw-current">Contraseña actual</label>
              <input id="pw-current" type="password" className="el__input" value={currentPw} onChange={e => setCurrentPw(e.target.value)} autoComplete="current-password" required />
            </div>
            <div className="settings__grid-2">
              <div className="el__field">
                <label className="el__label" htmlFor="pw-new">Contraseña nueva</label>
                <input id="pw-new" type="password" className="el__input" value={newPw} onChange={e => setNewPw(e.target.value)} autoComplete="new-password" minLength={6} required />
              </div>
              <div className="el__field">
                <label className="el__label" htmlFor="pw-confirm">Repite la contraseña nueva</label>
                <input id="pw-confirm" type="password" className="el__input" value={confirmPw} onChange={e => setConfirmPw(e.target.value)} autoComplete="new-password" minLength={6} required />
              </div>
            </div>
            {pwError && <p className="settings__error" role="alert">{pwError}</p>}
            <div className="settings__card-actions">
              <button type="submit" className="el__btn el__btn--primary" disabled={savingPw}>
                {savingPw ? 'Cambiando…' : 'Cambiar contraseña'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
