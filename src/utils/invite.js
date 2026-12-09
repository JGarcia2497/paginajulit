// Rutas y enlaces de invitación de deportistas.
// La web usa HashRouter: el enlace completo lleva "#/invite?token=...".

export function invitePath(token) {
  return `/invite?token=${encodeURIComponent(token)}`;
}

// Ruta interna (login/registro) que conserva el token para volver a la invitación.
export function withToken(path, token) {
  return token ? `${path}?token=${encodeURIComponent(token)}` : path;
}

export function buildInviteLink(token) {
  const base = import.meta.env.BASE_URL || '/';
  // Con base './' (por defecto en vite.config.js) el enlace se resuelve
  // contra la página actual, sin el hash.
  const pageUrl = new URL(base, window.location.href);
  pageUrl.hash = '';
  pageUrl.search = '';
  return `${pageUrl.href}#${invitePath(token)}`;
}
