// Mensaje de error de acceso que tiene que sobrevivir a un remontaje.
// Al entrar con Google, AuthProvider sustituye la pantalla de login por
// "Cargando sesión…" mientras busca el perfil; si la cuenta no tiene
// invitación se borra y el login vuelve a montarse desde cero, perdiendo
// su estado. El aviso se guarda aquí y el login lo recoge al montarse.
const KEY = 'julit_auth_error';

export function setAuthFlash(message) {
  try { sessionStorage.setItem(KEY, message); } catch { /* sin sessionStorage */ }
}

export function takeAuthFlash() {
  try {
    const msg = sessionStorage.getItem(KEY) || '';
    sessionStorage.removeItem(KEY);
    return msg;
  } catch {
    return '';
  }
}
