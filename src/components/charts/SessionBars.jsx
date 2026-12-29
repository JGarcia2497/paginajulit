import { parseKey } from '../today/todayUtils';
import './SessionBars.css';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const nf = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });

/* Último valor en grande, la media debajo y una barra por sesión con su número
   y su fecha (el mes solo cuando cambia). `items`: [{ key, date, value }] de la
   más antigua a la más reciente; `colorOf(value)` da el color de la barra. */
export default function SessionBars({ items, max, colorOf, ariaLabel }) {
  const last = items[items.length - 1];
  const mean = items.reduce((a, b) => a + b.value, 0) / items.length;
  return (
    <div className="sbars">
      <div className="sbars__figs">
        <span className="sbars__last">{nf.format(last.value)}</span>
        <span className="sbars__mean">media {nf.format(mean)}</span>
      </div>
      <ul className="sbars__list" aria-label={ariaLabel}>
        {items.map((it, i) => {
          const d = parseKey(it.date);
          const month = MONTHS[d.getMonth()];
          const showMonth = i === 0 || parseKey(items[i - 1].date).getMonth() !== d.getMonth();
          const text = `${d.getDate()} ${month}: ${nf.format(it.value)} de ${max}`;
          return (
            <li key={it.key} className="sbars__item" title={text}>
              <span className="sr-only">{text}</span>
              <span className="sbars__col" aria-hidden="true">
                <span className="sbars__num">{nf.format(it.value)}</span>
                <span className="sbars__bar" style={{ height: `${Math.max(8, (it.value / max) * 100)}%`, background: colorOf(it.value) }} />
              </span>
              <span className="sbars__day" aria-hidden="true">{d.getDate()}</span>
              <span className="sbars__month" aria-hidden="true">{showMonth ? month : ''}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
