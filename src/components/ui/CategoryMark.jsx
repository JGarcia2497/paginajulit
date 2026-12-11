import './CategoryMark.css';

/* Nombre de una categoría con una barrita vertical de su color a la
   izquierda (4×18 px; "sm": 3×14 px). Se usa donde aparecen categorías junto
   a sus subcategorías, para que la categoría resalte sobre ellas. */
export default function CategoryMark({ color, children, size = 'md', className = '', as: Tag = 'span', ...rest }) {
  return (
    <Tag className={`cmark cmark--${size} ${className}`} {...rest}>
      <span className="cmark__bar" style={{ background: color || 'var(--gray-400)' }} aria-hidden="true" />
      <span className="cmark__text">{children}</span>
    </Tag>
  );
}
