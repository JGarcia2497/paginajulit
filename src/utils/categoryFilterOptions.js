import { categoryColor } from './categoryColors';

// Opciones de los desplegables de filtro (FilterSelect) de Categoría y
// Subcategoría. Subcategoría: con una categoría elegida, solo las suyas; sin
// ella, todas agrupadas bajo su categoría (con su color).
export function buildCategoryFilterOptions(categories, subcategories, selectedCategoryId = null) {
  const categoryOptions = categories.map(c => ({ value: String(c.id), label: c.name }));

  if (selectedCategoryId != null) {
    return {
      categoryOptions,
      subcategoryFilter: {
        options: subcategories
          .filter(s => String(s.categoryId) === String(selectedCategoryId))
          .map(s => ({ value: String(s.id), label: s.name })),
        groups: null,
      },
    };
  }

  const groups = categories
    .filter(c => subcategories.some(s => String(s.categoryId) === String(c.id)))
    .map(c => ({ id: String(c.id), label: c.name, color: categoryColor(c.id, categories) }));
  const options = subcategories.map(s => ({ value: String(s.id), label: s.name, group: String(s.categoryId) }));
  return { categoryOptions, subcategoryFilter: { options, groups } };
}
