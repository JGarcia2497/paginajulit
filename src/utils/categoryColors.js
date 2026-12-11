// Color de cada categoría de ejercicio (punto de la tarjeta, inicial de la
// ventana Categorías...). Las categorías no guardan un color propio, así que
// se saca uno fijo de su id: siempre el mismo para la misma categoría, aunque
// se creen o borren otras.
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

export function categoryColor(categoryOrId) {
  const cat = categoryOrId && typeof categoryOrId === 'object' ? categoryOrId : null;
  if (cat?.color) return cat.color;
  const id = String(cat ? cat.id : (categoryOrId ?? ''));
  if (!id) return 'var(--gray-400)';
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
