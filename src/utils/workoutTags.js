import { getTagIds } from './clientGroups';

/* Etiquetas de un entrenamiento listas para pintar, sin nombres repetidos:
   - Si está etiquetado con un grupo y con alguno de sus subgrupos, el grupo
     sobra (ya va implícito) y solo se muestra el subgrupo.
   - El subgrupo sale solo con su nombre ("1ª Nacional"); el nombre completo
     ("Tolosa Eskubaloia › 1ª Nacional") va en `title`. Si dos subgrupos de
     grupos distintos se llaman igual, esos dos sí llevan el grupo delante.
   - Al final, cualquier nombre que aún se repita se muestra una sola vez.
   En el constructor se pasa { hideCoveredGroups: false } para poder quitar
   cada etiqueta elegida, también el grupo.
   Devuelve [{ key, name, title, kind: 'group' | 'subgroup' | 'client' }]. */
export function workoutTagChips(workoutOrTags, groups, subgroups, clients, { hideCoveredGroups = true } = {}) {
  const t = workoutOrTags && 'tags' in workoutOrTags ? getTagIds(workoutOrTags) : getTagIds({ tags: workoutOrTags });
  const groupById = new Map(groups.map(g => [String(g.id), g]));
  const subById = new Map(subgroups.map(s => [String(s.id), s]));
  const clientById = new Map((clients || []).map(c => [String(c.id), c]));

  const subs = t.subgroupIds.map(id => subById.get(id)).filter(Boolean);
  const coveredGroups = new Set(hideCoveredGroups ? subs.map(s => String(s.categoryId)) : []);
  const subNameCount = subs.reduce((m, s) => m.set(s.name, (m.get(s.name) || 0) + 1), new Map());

  const chips = [];
  t.groupIds.forEach(id => {
    const g = groupById.get(id);
    if (g && !coveredGroups.has(id)) chips.push({ key: `g:${id}`, name: g.name, title: g.name, kind: 'group' });
  });
  subs.forEach(s => {
    const parent = groupById.get(String(s.categoryId));
    const full = parent ? `${parent.name} › ${s.name}` : s.name;
    chips.push({ key: `s:${s.id}`, name: subNameCount.get(s.name) > 1 ? full : s.name, title: full, kind: 'subgroup' });
  });
  t.clientIds.forEach(id => {
    const c = clientById.get(id);
    if (c) {
      const name = `${c.firstName || ''} ${c.lastName || ''}`.trim();
      chips.push({ key: `c:${id}`, name, title: `Cliente: ${name}`, kind: 'client' });
    }
  });

  const seen = new Set();
  return chips.filter(c => {
    const k = c.name.toLocaleLowerCase('es');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
