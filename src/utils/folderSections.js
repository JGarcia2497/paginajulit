import { getTagIds, workoutTaggedWith } from './clientGroups';

function stripAccents(str) {
  if (!str) return '';
  return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/* Secciones de grupos (chips de Sesiones, panel de Ciclos y Programas) de una lista de elementos
   etiquetados (sesiones, ciclos): Todos · un desplegable por grupo (con sus
   subgrupos) · subgrupos sueltos · Clientes (desplegable) · Sin etiquetar.
   Los elementos llevan `tags` { groupIds, subgroupIds, clientIds }. */
export function buildFolderSections(items, groups, subgroups, clients) {
  const countFor = (id) => items.filter(w => workoutTaggedWith(w, id, subgroups)).length;
  const secs = [{ key: 'all', label: 'Todos', count: items.length }];
  // Un grupo sin subgrupos es una opción normal, sin desplegable vacío.
  const groupSection = (g) => {
    const children = subgroups
      .filter(sg => String(sg.categoryId) === String(g.id))
      .map(sg => ({ key: `g:${sg.id}`, label: sg.name, count: countFor(sg.id) }));
    return children.length > 0
      ? { id: `g-${g.id}`, key: `g:${g.id}`, label: g.name, count: countFor(g.id), children }
      : { key: `g:${g.id}`, label: g.name, count: countFor(g.id) };
  };

  // Solo los clientes que tienen algún entrenamiento etiquetado
  const nameOf = (id) => {
    const c = clients.find(cl => String(cl.id) === String(id));
    return c ? `${c.firstName} ${c.lastName}` : null;
  };
  const taggedClientIds = [...new Set(items.flatMap(w => getTagIds(w).clientIds))]
    .filter(id => nameOf(id))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'));
  const clientItems = taggedClientIds.map(id => ({
    key: `c:${id}`,
    label: nameOf(id),
    count: items.filter(w => getTagIds(w).clientIds.includes(id)).length
  }));

  // Si existe un grupo que se llama "Clientes", el desplegable de
  // deportistas se funde con él para que no salgan dos "Clientes".
  const isClientesName = (n) => stripAccents(String(n || '').trim()) === 'clientes';
  const clientesGroup = groups.find(g => isClientesName(g.name));

  groups.forEach(g => {
    if (g === clientesGroup) return;
    secs.push(groupSection(g));
  });
  const groupIdSet = new Set(groups.map(g => String(g.id)));
  subgroups
    .filter(sg => !groupIdSet.has(String(sg.categoryId)))
    .forEach(sg => secs.push({ key: `g:${sg.id}`, label: sg.name, count: countFor(sg.id) }));

  if (clientesGroup) {
    const base = groupSection(clientesGroup);
    const children = [...(base.children || []), ...clientItems];
    secs.push(children.length > 0
      ? { ...base, id: `g-${clientesGroup.id}`, children, clients: true }
      : { ...base, clients: true });
  } else if (clientItems.length > 0) {
    secs.push({ id: 'clients', label: 'Clientes', children: clientItems, clients: true,
      count: items.filter(w => getTagIds(w).clientIds.some(id => nameOf(id))).length });
  }
  secs.push({
    key: 'none',
    label: 'Sin etiquetar',
    count: items.filter(w => {
      const t = getTagIds(w);
      return t.groupIds.length === 0 && t.subgroupIds.length === 0 && t.clientIds.length === 0;
    }).length
  });
  return secs;
}
