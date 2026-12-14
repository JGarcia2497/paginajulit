import './SegmentedControl.css';

/* Control segmentado compacto (p. ej. Todos / Fuerza / Cardio). Misma altura
   que FilterSelect: 44 px, o 32 px con size="sm" (panel del constructor).
   Cada opción es un botón con aria-pressed, así funciona con teclado. */
export default function SegmentedControl({ options, value, onChange, ariaLabel, size = 'md', className = '' }) {
  return (
    <div className={`seg ${size === 'sm' ? 'seg--sm' : ''} ${className}`} role="group" aria-label={ariaLabel}>
      {options.map(opt => {
        const on = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            className={`seg__btn ${on ? 'seg__btn--on' : ''}`}
            aria-pressed={on}
            onClick={() => onChange(opt.value)}
            title={opt.title}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
