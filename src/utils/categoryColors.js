// Color de cada categoría de ejercicio (punto de la tarjeta, inicial de la
// ventana Categorías...). Las categorías no guardan un color propio: se
// reparte la paleta por orden de creación, así no se repiten colores (hasta
// 12 categorías) y una categoría nueva no cambia el color de las que ya
// había. Sin la lista de categorías se saca uno fijo de su id.
const PALETTE = [
  '#4F46E5', // índigo
  '#059669', // verde
  '#D97706', // ámbar
  '#DC2626', // rojo
  '#0891B2', // cian
  '#7C3AED', // violeta
  '#DB2777', // rosa
  '#65A30D', // lima
  '#2563EB', // azul
  '#EA580C', // naranja
  '#0D9488', // turquesa
  '#9333EA', // púrpura
];

function hashColor(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

const orderCache = new WeakMap();
function creationOrder(categories) {
  let order = orderCache.get(categories);
  if (!order) {
    const sorted = [...categories].sort((a, b) =>
      String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id).localeCompare(String(b.id)));
    order = new Map(sorted.map((c, i) => [String(c.id), i]));
    orderCache.set(categories, order);
  }
  return order;
}

export function categoryColor(categoryId, categories = null) {
  if (categoryId === null || categoryId === undefined || categoryId === '') return 'var(--gray-400)';
  const id = String(categoryId);
  if (Array.isArray(categories)) {
    const cat = categories.find(c => String(c.id) === id);
    if (cat?.color) return cat.color;
    const idx = creationOrder(categories).get(id);
    if (idx !== undefined) return PALETTE[idx % PALETTE.length];
  }
  return hashColor(id);
}
