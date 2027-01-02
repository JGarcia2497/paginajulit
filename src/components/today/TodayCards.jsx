import { useEffect, useRef, useState } from 'react';
import { Maximize2, Search, X } from 'lucide-react';
import ScrollShadow from '../ui/ScrollShadow';
import { createFocusTrap } from '../../utils/focusTrap';
import { overlayCloseProps } from '../../utils/overlayClose';

/* Tarjetas de debajo del calendario de Hoy. Cada una es un objeto (lo arma
   TodayDashboard) que sirve igual para la tarjeta y para su ventana ampliada:
     id, title, icon, help      textos y grid-area
     count, subtitle            número de elementos y periodo en gris
     state, error, onRetry      'loading' | 'error' | 'ready'
     empty                      línea gris si no hay nada
     items, keyOf(item)         todos los elementos (con clientName)
     row(item)                  la fila (ver TodayRows.jsx) */

function CardBody({ card, items, empty, columns = false }) {
  if (card.state === 'loading') return <p className="tcard__state" role="status">Cargando…</p>;
  if (card.state === 'error') {
    return (
      <div className="tcard__state tcard__state--error" role="alert">
        <p>No se pudo cargar. {card.error}</p>
        <button type="button" className="el__btn el__btn--ghost" onClick={card.onRetry}>Reintentar</button>
      </div>
    );
  }
  if (items.length === 0) return <p className="tcard__state">{empty}</p>;
  return (
    <ul className={`tcard__list ${columns ? 'tcard__list--columns' : ''}`}>
      {items.map(item => <li key={card.keyOf(item)}>{card.row(item)}</li>)}
    </ul>
  );
}

/* Tarjeta de alto fijo: no crece nunca; lo que no cabe, con scroll dentro. */
export function TodayCard({ card, onExpand }) {
  const Icon = card.icon;
  const titleId = `today-${card.id}-title`;
  return (
    <section className={`tcard tcard--${card.id}`} aria-labelledby={titleId}>
      <header className="tcard__head">
        <h2 className="tcard__title" id={titleId}>
          <button type="button" className="tcard__open" onClick={onExpand} title={`${card.help}\nPulsa para ampliar`} aria-haspopup="dialog">
            <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
            {card.title}
          </button>
        </h2>
        {card.state === 'ready' && <span className="tcard__count">{card.count}</span>}
        {card.subtitle && <span className="tcard__sub">{card.subtitle}</span>}
        <button type="button" className="tcard__expand" onClick={onExpand} aria-label={`Ampliar ${card.title}`} title="Ampliar" aria-haspopup="dialog">
          <Maximize2 size={14} strokeWidth={2} aria-hidden="true" />
        </button>
      </header>
      <ScrollShadow className="tcard__body" innerClassName="tcard__scroll">
        <CardBody card={card} items={card.items} empty={card.empty} />
      </ScrollShadow>
    </section>
  );
}

const normalize = (t) => (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* Ventana ampliada: todos los elementos en dos columnas, con buscador de
   cliente. Lo que se resuelve sale de la lista y la ventana sigue abierta.
   - blocked: hay un menú o una ventana de sesión encima; Escape y el clic
     fuera son para ellos, no para esta. */
export function TodayCardWindow({ card, blocked, onClose }) {
  const [query, setQuery] = useState('');
  const ref = useRef(null);
  const Icon = card.icon;
  const q = normalize(query.trim());
  const items = q ? card.items.filter(i => normalize(i.clientName).includes(q)) : card.items;

  useEffect(() => {
    if (blocked) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, blocked]);

  useEffect(() => {
    const release = createFocusTrap(ref.current, document.activeElement);
    // En pantallas táctiles, sin foco en el buscador: abriría el teclado.
    if (window.matchMedia?.('(pointer: coarse)').matches) ref.current.focus({ preventScroll: true });
    return release;
  }, []);

  // Al resolver un elemento desaparece el botón que tenía el foco: se
  // devuelve a la ventana para poder seguir con el teclado.
  useEffect(() => {
    if (!blocked && document.activeElement === document.body) ref.current?.focus({ preventScroll: true });
  }, [blocked, card.items.length]);

  const overlay = overlayCloseProps(onClose);
  return (
    <div ref={overlay.ref} className="el__modal-overlay tcwin__overlay" role="dialog" aria-modal="true" aria-labelledby="tcwin-title"
      onMouseDown={(e) => { if (blocked) e.currentTarget.dataset.pressedOnOverlay = ''; else overlay.onMouseDown(e); }} onClick={overlay.onClick}>
      <div className="el__modal tcwin" ref={ref} tabIndex={-1}>
        <header className="tcwin__head">
          <h2 className="tcwin__title" id="tcwin-title"><Icon size={16} strokeWidth={1.75} aria-hidden="true" />{card.title}</h2>
          {card.state === 'ready' && <span className="tcard__count">{card.count}</span>}
          {card.subtitle && <span className="tcwin__sub">{card.subtitle}</span>}
          <label className="tcwin__search">
            <Search size={14} strokeWidth={2.25} aria-hidden="true" />
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Buscar cliente" aria-label="Buscar cliente" />
          </label>
          <button type="button" className="tcwin__close" onClick={onClose} aria-label="Cerrar"><X size={18} strokeWidth={2} aria-hidden="true" /></button>
        </header>
        <ScrollShadow className="tcwin__body" innerClassName="tcwin__scroll">
          <CardBody card={card} items={items} empty={q && card.items.length > 0 ? 'Ningún cliente coincide con la búsqueda.' : card.empty} columns />
        </ScrollShadow>
      </div>
    </div>
  );
}
