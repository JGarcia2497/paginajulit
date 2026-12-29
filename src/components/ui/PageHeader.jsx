import './PageHeader.css';

/* Cabecera común de cada pantalla del entrenador: tarjeta azul claro de UNA
   sola línea (40 px): título, `children` (subpestañas, buscador...), el
   subtítulo en gris y, a la derecha, los botones. `subtitle` solo lleva datos
   útiles (la fecha, el número de bloques...), nunca una frase descriptiva.
   Variantes: `ph--bar` (constructores, sin esquinas) y `ph--two` (ficha del
   cliente: título y subtítulo en dos líneas, 56 px como mucho).

   Botones: `ph__btn` (el principal) y `ph__btn ph__btn--ghost` (secundario).
   En los secundarios el texto va en <span className="ph__btn-label"> y el
   botón lleva `title`: en anchos pequeños se quedan solo con el icono. */
export default function PageHeader({ title, subtitle, actions, children, leading, titleId, className = '', as: Tag = 'h1' }) {
  return (
    <header className={`ph ${className}`}>
      <div className="ph__main">
        {leading && <div className="ph__leading">{leading}</div>}
        <div className="ph__text">
          <Tag id={titleId} className="ph__title">{title}</Tag>
          {subtitle && <p className="ph__subtitle">{subtitle}</p>}
        </div>
        {children && <div className="ph__extra">{children}</div>}
        {actions && <div className="ph__actions">{actions}</div>}
      </div>
    </header>
  );
}
