import { useEffect, useState } from 'react';
import { storage } from '../services/storage';
import { normalizeTemplates } from '../utils/messages';

/* Plantillas de mensaje de la organización, con una copia en memoria para no
   pedirlas en cada fila. Mientras llegan (o si fallan) valen las de por defecto. */
let cache = null;
const listeners = new Set();

export function resetMessageTemplates(next) {
  cache = next ? { promise: Promise.resolve(next), value: next } : null;
  listeners.forEach(l => l());
}

function load() {
  if (!cache) {
    cache = { promise: null, value: null };
    cache.promise = storage.getMessageTemplates().then(v => { cache.value = v; listeners.forEach(l => l()); return v; });
  }
  return cache;
}

export function useMessageTemplates() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force(n => n + 1);
    listeners.add(l);
    load();
    return () => listeners.delete(l);
  }, []);
  return cache?.value || normalizeTemplates(null);
}
