import { useEffect, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { getThemePref, setThemePref, subscribeTheme, applyTheme, resolveTheme } from '../utils/theme';

/* Devuelve { pref, theme, setPref }: lo elegido y lo que se ve ahora. */
export function useTheme() {
  const pref = useSyncExternalStore(subscribeTheme, getThemePref, () => 'light');
  const { pathname } = useLocation();
  return { pref, theme: resolveTheme(pref, pathname), setPref: setThemePref };
}

/* Mantiene data-theme de <html> al día (cambio de preferencia, de ruta y,
   en Automático, del tema del sistema). Se monta una vez en App. */
export function useThemeSync() {
  const { pref } = useTheme();
  const { pathname } = useLocation();
  useEffect(() => {
    applyTheme(pref, pathname);
    if (pref !== 'auto' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => applyTheme(pref, pathname);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [pref, pathname]);
}
