import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from '../utils/toast';
import { confirmNextExit, historyIndex, isClosedEntry, markClosedEntry } from '../utils/navHistory';

/* Constructor con ruta propia dentro de su lista: `${base}/new` y
   `${base}/<id>/edit`. La lista sigue montada debajo, así que al volver está
   como se dejó.
     load      (id) => Promise con lo que se edita (o nada si no existe)
     missing   aviso si no se puede abrir ("Esa sesión ya no existe.")
   Devuelve `builder` (null en la lista; { loading } mientras se abre;
   { item } con el constructor, item null si es nuevo) y cómo abrir y cerrar. */
export function useBuilderRoute(base, load, missing) {
  const { pathname, key, state } = useLocation();
  const navigate = useNavigate();
  const rest = pathname.slice(base.length).replace(/^\/+|\/+$/g, '');
  const rawId = rest.match(/^([^/]+)\/edit$/)?.[1];
  const id = rawId ? decodeURIComponent(rawId) : null;
  const isNew = rest === 'new';
  const [loaded, setLoaded] = useState(null); // { id, item }

  // Una ruta que no existe, o un constructor que ya se cerró: a la lista.
  // Se mira una vez por entrada: al cerrar, este mismo se apunta como cerrado.
  const closed = useMemo(() => isClosedEntry(key), [key]);
  const invalid = rest !== '' && ((!isNew && !id) || closed);
  useEffect(() => {
    if (invalid) navigate(base, { replace: true });
  }, [invalid, base, navigate]);

  useEffect(() => {
    if (!id || invalid) { setLoaded(null); return undefined; }
    let alive = true;
    load(id)
      .catch(err => { console.warn('No se pudo abrir en el constructor', err); return null; })
      .then(item => {
        if (!alive) return;
        if (item) { setLoaded({ id, item }); return; }
        toast.error(missing);
        navigate(base, { replace: true });
      });
    return () => { alive = false; };
    // `load` y `missing` son siempre los mismos en cada lista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, invalid]);

  // Guardado o descartado: se vuelve a la pantalla desde la que se abrió. Con
  // un enlace directo no hay ninguna detrás y se va a la lista.
  const close = () => {
    confirmNextExit();
    markClosedEntry(key);
    if (state?.firstScreen) markClosedEntry(state.firstScreen);
    if (historyIndex() > 0 && !state?.firstScreen) navigate(-1);
    else navigate(base, { replace: true });
  };

  let builder = null;
  if (isNew && !invalid) builder = { key: 'new', item: null };
  else if (id && !invalid) builder = loaded?.id === id ? { key: id, item: loaded.item } : { loading: true };

  return {
    builder,
    openNew: () => navigate(`${base}/new`),
    openEdit: (itemId) => navigate(`${base}/${encodeURIComponent(itemId)}/edit`),
    close,
  };
}
