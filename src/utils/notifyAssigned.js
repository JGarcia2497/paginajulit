/* Aviso "Avisar" tras asignar sesiones (fase 11). El modal de asignar lo
   dispara y <NotifyAssignedHost /> (montado una vez en main.jsx) enseña los
   botones WhatsApp / Email de cada cliente con la plantilla "Sesión asignada". */
const listeners = new Set();

export function openNotifyAssigned(items) {
  if (items?.length) listeners.forEach(l => l(items));
}

export function subscribeNotifyAssigned(l) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/* items = [{ client, titles: [...], days: ['YYYY-MM-DD', ...] }] a partir de las asignaciones guardadas. */
export function groupAssigned(saved, clients) {
  const byId = new Map((clients || []).map(c => [String(c.id), c]));
  const out = new Map();
  (saved || []).forEach(a => {
    const client = byId.get(String(a.clientId));
    if (!client) return;
    const cur = out.get(String(a.clientId)) || { client, titles: [], days: [] };
    const t = a.plannedSnapshot?.name || 'Sesión';
    if (!cur.titles.includes(t)) cur.titles.push(t);
    if (a.scheduledAt && !cur.days.includes(a.scheduledAt)) cur.days.push(a.scheduledAt);
    out.set(String(a.clientId), cur);
  });
  return [...out.values()];
}
