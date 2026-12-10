import { ChevronDown, ChevronRight, FolderTree, PanelLeftClose } from 'lucide-react';

/* Panel de grupos de Entrenamientos › Sesiones: tarjeta con acordeón.
   - Cada grupo es un desplegable con sus subgrupos dentro. El nombre filtra
     (grupo = también lo etiquetado con sus subgrupos); la flecha abre o
     cierra el desplegable.
   - "Clientes" es un desplegable más, con los deportistas que tienen
     entrenamientos etiquetados.
   - `open` ({ [id]: true }) se recuerda fuera (useStoredState).
   Las claves de carpeta son las de WorkoutManager: 'all' | 'none' |
   'g:<id grupo o subgrupo>' | 'c:<id cliente>'. */
export default function WorkoutFolders({ sections, folder, onSelect, open, onToggle, onCollapse }) {
  const item = (it, sub = false) => (
    <button
      key={it.key}
      type="button"
      className={`wf__item ${sub ? 'wf__item--sub' : ''} ${folder === it.key ? 'wf__item--active' : ''}`}
      onClick={() => onSelect(it.key)}
      aria-current={folder === it.key ? 'true' : undefined}
      title={it.label}
    >
      <span className="wf__name">{it.label}</span>
      <span className="wf__count">{it.count}</span>
    </button>
  );

  return (
    <aside className="wf" aria-label="Grupos de entrenamientos">
      <div className="wf__head">
        <FolderTree size={16} strokeWidth={1.75} aria-hidden="true" />
        <span className="wf__title">Grupos</span>
        <button type="button" className="wf__collapse" onClick={onCollapse} aria-label="Plegar el panel de grupos" title="Plegar el panel">
          <PanelLeftClose size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div className="wf__scroll">
        {sections.map(sec => {
          if (!sec.children) return item(sec);
          const isOpen = !!open[sec.id];
          const panelId = `wf-panel-${sec.id}`;
          return (
            <div key={sec.id} className={`wf__group ${isOpen ? 'wf__group--open' : ''}`}>
              <div className="wf__group-head">
                <button
                  type="button"
                  className="wf__toggle"
                  onClick={() => onToggle(sec.id)}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  aria-label={`${isOpen ? 'Cerrar' : 'Abrir'} ${sec.label}`}
                >
                  {isOpen
                    ? <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
                    : <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />}
                </button>
                {sec.key ? (
                  <button
                    type="button"
                    className={`wf__item wf__item--group ${folder === sec.key ? 'wf__item--active' : ''}`}
                    onClick={() => onSelect(sec.key)}
                    aria-current={folder === sec.key ? 'true' : undefined}
                    title={sec.label}
                  >
                    <span className="wf__name">{sec.label}</span>
                    <span className="wf__count">{sec.count}</span>
                  </button>
                ) : (
                  // "Clientes" no filtra por sí mismo: el nombre también abre/cierra.
                  <button type="button" className="wf__item wf__item--group" onClick={() => onToggle(sec.id)} aria-expanded={isOpen} aria-controls={panelId}>
                    <span className="wf__name">{sec.label}</span>
                    <span className="wf__count">{sec.children.length}</span>
                  </button>
                )}
              </div>
              {isOpen && (
                <div id={panelId} className="wf__children">
                  {sec.children.length === 0
                    ? <p className="wf__empty">{sec.emptyText || 'Nada todavía.'}</p>
                    : sec.children.map(ch => item(ch, true))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
