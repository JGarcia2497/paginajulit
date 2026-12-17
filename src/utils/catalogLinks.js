// Accesos directos a Ajustes → Catálogos desde las pantallas donde se usan
// los catálogos (ejercicios, tests, grupos). La gestión vive en Ajustes; aquí
// solo se construye la ruta con el catálogo ya abierto.
export const CATALOG_SECTIONS = {
  ejercicios: 'Categorías de ejercicios',
  tests: 'Tests',
  grupos: 'Grupos y etiquetas',
  festivos: 'Festivos',
  checkin: 'Check-in',
  mensajes: 'Plantillas de mensaje',
};

export function catalogPath(section) {
  return `/coach/settings/catalogs?catalogo=${encodeURIComponent(section)}`;
}
