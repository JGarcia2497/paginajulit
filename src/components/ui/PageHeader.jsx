import './PageHeader.css';

/* Cabecera común de cada pantalla del entrenador: tarjeta azul (--accent) con
   el título en blanco, un subtítulo opcional y, a la derecha, los botones
   principales de la pantalla. `children` va en una segunda fila dentro de la
   misma tarjeta (subpestañas, buscador...).

   Para los botones usa las clases `ph__btn` (blanco, el principal) y
   `ph__btn ph__btn--ghost` (transparente con borde blanco). */
export default function PageHeader({ title, subtitle, actions, children, leading, titleId, className = '', as: Tag = 'h1' }) {
  return (
    <header className={`ph ${className}`}>
      <div className="ph__main">
        {leading && <div className="ph__leading">{leading}</div>}
        <div className="ph__text">
          <Tag id={titleId} className="ph__title">{title}</Tag>
          {subtitle && <p className="ph__subtitle">{subtitle}</p>}
        </div>
        {actions && <div className="ph__actions">{actions}</div>}
      </div>
      {children && <div className="ph__extra">{children}</div>}
    </header>
  );
}
