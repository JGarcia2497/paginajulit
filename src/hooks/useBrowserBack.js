import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useBlocker, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { onWindowOpen, topWindowClose } from '../utils/backWindows';
import { confirmDiscardUnsaved } from '../utils/unsavedChanges';
import { historyIndex, isClosedEntry, takeConfirmedExit } from '../utils/navHistory';

/* Botones atrás y adelante del navegador en la web del entrenador:
   1. Con una ventana abierta, atrás solo cierra la de encima.
   2. Con cambios sin guardar en un constructor, cualquier salida pide la misma
      confirmación que "Salir"; si se cancela, todo queda como estaba.
   3. Adelante no reabre un constructor que ya se cerró.
   4. Al volver a una pantalla se recupera la posición de la página. */
export function useBrowserBack() {
  const location = useLocation();
  const navigate = useNavigate();
  const index = useRef(historyIndex());
  const cameFromFirst = useRef(false);

  useEffect(() => {
    // Una ventana abierta en la primera pantalla: sin nada detrás, atrás
    // saldría de la web. Se duplica la entrada para poder cerrarla.
    return onWindowOpen(() => setTimeout(() => {
      if (!topWindowClose() || historyIndex() > 0) return;
      const { usr, key } = window.history.state || {}; // lo que guarda el router
      navigate(window.location.hash.slice(1) || '/', { state: { ...usr, firstScreen: key } });
    }, 0));
  }, [navigate]);

  useEffect(() => {
    // Al volver de esa entrada duplicada a la original, se sigue hacia atrás.
    const back = cameFromFirst.current && historyIndex() === 0;
    cameFromFirst.current = !!location.state?.firstScreen;
    index.current = historyIndex();
    if (back) window.history.back();
  }, [location]);

  const shouldBlock = useCallback(({ currentLocation, nextLocation, historyAction }) => {
    if (takeConfirmedExit()) return false;
    if (historyAction === 'POP') {
      const close = topWindowClose();
      if (close) { afterReturn(close); return true; }
      if (historyIndex() > index.current && isClosedEntry(nextLocation.key)) return true;
    }
    return currentLocation.pathname !== nextLocation.pathname && !confirmDiscardUnsaved();
  }, []);
  const blocker = useBlocker(shouldBlock);
  useEffect(() => { if (blocker.state === 'blocked') blocker.reset(); }, [blocker]);

  useScrollMemory(location);
}

/* Al bloquear "atrás", el navegador ya ha cambiado de entrada y el router la
   repone; la ventana se cierra justo después, por si cerrarla también navega. */
function afterReturn(close) {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    window.removeEventListener('popstate', run);
    setTimeout(close, 0);
  };
  window.addEventListener('popstate', run);
  setTimeout(run, 300);
}

/* ── Posición de la página ──
   Se apunta por entrada del historial: la de la página y la de las listas con
   scroll propio marcadas con data-scroll="nombre". */
const STORE = 'julit.posiciones';
const positions = (() => {
  try { return new Map(JSON.parse(window.sessionStorage.getItem(STORE)) || []); } catch { return new Map(); }
})();
const nameOf = (target) => (target === document ? 'page' : target?.dataset?.scroll);
const elementOf = (name) => (name === 'page' ? document.scrollingElement : document.querySelector(`[data-scroll="${name}"]`));
const clientOf = (loc) => new URLSearchParams(loc.search).get('cliente');

function useScrollMemory(location) {
  const type = useNavigationType();
  const previous = useRef(null);
  const key = useRef(location.key);
  const restoring = useRef(false);
  const lastList = useRef(new Map()); // ruta → última posición de la lista, para "Volver"

  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    const onScroll = (e) => {
      const name = nameOf(e.target);
      if (!name || restoring.current) return;
      positions.set(key.current, { ...positions.get(key.current), [name]: elementOf(name)?.scrollTop || 0 });
    };
    const save = () => {
      try { window.sessionStorage.setItem(STORE, JSON.stringify([...positions].slice(-60))); } catch { /* sin almacenamiento */ }
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('pagehide', save);
    };
  }, []);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = location;
    key.current = location.key;
    if (from === location && type !== 'POP') return undefined;
    if (from && !clientOf(from)) lastList.current.set(from.pathname, positions.get(from.key));

    const samePage = from && from.pathname === location.pathname && clientOf(from) === clientOf(location);
    let target = positions.get(location.key);
    if (type !== 'POP') {
      if (samePage) { positions.set(location.key, positions.get(from.key)); return undefined; }
      // "Volver" de una ficha a su lista también la deja donde estaba.
      target = from?.pathname === location.pathname && clientOf(from) && !clientOf(location)
        ? lastList.current.get(location.pathname)
        : undefined;
      if (!target) { window.scrollTo(0, 0); return undefined; }
      positions.set(location.key, target);
    }
    return restore(target || { page: 0 }, restoring);
  }, [location, type]);
}

/* La lista puede tardar en cargar: se insiste hasta que la página es bastante
   larga, o hasta que el usuario la mueve. */
function restore(target, restoring) {
  const end = performance.now() + 4000;
  const events = ['wheel', 'touchstart', 'mousedown', 'keydown'];
  let frame = 0;
  const stop = () => {
    restoring.current = false;
    cancelAnimationFrame(frame);
    events.forEach(n => window.removeEventListener(n, stop));
  };
  const step = () => {
    const pending = Object.entries(target).filter(([name, top]) => {
      const el = elementOf(name);
      if (!el) return true;
      if (Math.abs(el.scrollTop - top) > 1) el.scrollTop = top;
      return Math.abs(el.scrollTop - top) > 1;
    });
    if (pending.length === 0 || performance.now() > end) frame = requestAnimationFrame(stop);
    else frame = requestAnimationFrame(step);
  };
  restoring.current = true;
  events.forEach(n => window.addEventListener(n, stop, { passive: true }));
  step();
  return stop;
}
