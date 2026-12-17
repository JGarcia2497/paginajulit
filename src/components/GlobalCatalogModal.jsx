import { useState, useEffect, Fragment } from 'react';
import { toast } from '../utils/toast';
import { storage, KEYS } from '../services/storage';
import { MAX_FREQUENCY_WEEKS, JUMP_TESTS } from '../utils/periodicTests';
import './GlobalCatalogModal.css';
import { overlayCloseProps } from '../utils/overlayClose';

// Catálogos de segundo nivel y el catálogo padre del que cuelgan (su campo
// categoryId apunta a un elemento de ese padre).
const PARENT_CATALOG = {
  [KEYS.EX_SUBCATEGORIES]: KEYS.EX_CATEGORIES,
  [KEYS.SUBGROUPS]: KEYS.GROUPS
};

const ALL_CATALOGS = [
  { key: KEYS.EX_CATEGORIES, label: 'Categorías de Ejercicios' },
  { key: KEYS.EX_SUBCATEGORIES, label: 'Subcategorías de Ejercicios' },
  { key: KEYS.GROUPS, label: 'Grupos' },
  { key: KEYS.SUBGROUPS, label: 'Subgrupos' },
  { key: KEYS.SPORTS, label: 'Deportes' },
  { key: KEYS.TEAMS, label: 'Equipos / Clubes' },
  { key: KEYS.TEST_CATEGORIES, label: 'Categorías de Test' },
  { key: KEYS.TEST_DEFINITIONS, label: 'Definiciones de Tests' }
];

export default function GlobalCatalogModal({
  // Cada página declara qué catálogos le pertenecen (p. ej. la Librería de
  // Ejercicios solo pasa las categorías/subcategorías de ejercicio). Sin
  // "contextKeys" no se abre ningún catálogo a propósito: antes había un modo
  // "complete" que volcaba los diez catálogos de la app en cualquier página,
  // mezclando cosas de clientes con cosas de ejercicios o de tests.
  contextKeys = [],
  initialActiveKey = null,
  title = 'Administración de Catálogos',
  onClose,
  onRefresh,
  // inline: se pinta dentro de la página (Ajustes → Catálogos) en vez de
  // como ventana emergente, sin fondo oscuro ni botón de cerrar.
  inline = false
}) {
  const catalogsToShow = ALL_CATALOGS.filter(c => contextKeys.includes(c.key));

  const [activeKey, setActiveKey] = useState(initialActiveKey || catalogsToShow[0]?.key || '');
  const parentKey = PARENT_CATALOG[activeKey] || null;
  const isChildCatalog = !!parentKey;
  const parentLabel = activeKey === KEYS.SUBGROUPS ? 'Grupo' : 'Categoría';
  const parentFieldLabel = parentLabel === 'Grupo' ? 'Grupo al que pertenece' : 'Categoría a la que pertenece';
  const [items, setItems] = useState([]);
  
  // Listas auxiliares para relaciones en subformularios
  const [parentItems, setParentItems] = useState([]); // categorías o grupos del catálogo padre
  const [testCategories, setTestCategories] = useState([]);
  
  // Estados para creación
  const [newName, setNewName] = useState('');
  const [extraField, setExtraField] = useState(''); // description (para grupos) o categoryId (para subcategorías) o code (para tipos)
  const [newDefinitionCategory, setNewDefinitionCategory] = useState('');
  const [newDefinitionType, setNewDefinitionType] = useState('number');
  const [newDefinitionUnit, setNewDefinitionUnit] = useState('');
  const [newDefinitionAllowClientEntry, setNewDefinitionAllowClientEntry] = useState(false);
  const [newDefinitionFreq, setNewDefinitionFreq] = useState('');
  // Qué se considera mejorar en el test (para el color del cambio en la ficha)
  const [newDefinitionDirection, setNewDefinitionDirection] = useState('higher');
  const [editingDefinitionDirection, setEditingDefinitionDirection] = useState('higher');
  const [editingDefinitionFreq, setEditingDefinitionFreq] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Estados para edición inline
  const [editingId, setEditingId] = useState(null);
  const [editingName, setEditingName] = useState('');
  const [editingExtra, setEditingExtra] = useState('');
  const [editingDefinitionCategory, setEditingDefinitionCategory] = useState('');
  const [editingDefinitionType, setEditingDefinitionType] = useState('number');
  const [editingDefinitionUnit, setEditingDefinitionUnit] = useState('');
  const [editingDefinitionAllowClientEntry, setEditingDefinitionAllowClientEntry] = useState(false);

  // Cargar registros del catálogo activo
  useEffect(() => {
    async function loadCatalogItems() {
      setErrorMsg('');
      setNewName('');
      setExtraField('');
      setEditingId(null);

      const data = await storage.getEntities(activeKey);
      
      // Ordenar alfabéticamente
      data.sort((a, b) => a.name.localeCompare(b.name));
      setItems(data);

      // Si es subcategoría, necesitamos cargar las categorías para el select
      if (isChildCatalog) {
        const cats = (await storage.getEntities(parentKey)).sort((a, b) => a.name.localeCompare(b.name));
        setParentItems(cats);
        if (cats.length > 0) {
          setExtraField(String(cats[0].id));
        }
      }

      // Si es definiciones de test, cargar categorías de test
      if (activeKey === KEYS.TEST_DEFINITIONS) {
        const testCats = await storage.getEntities(KEYS.TEST_CATEGORIES);
        setTestCategories(testCats);
        if (testCats.length > 0) {
          setNewDefinitionCategory(String(testCats[0].id));
        }
        setNewDefinitionType('number');
        setNewDefinitionUnit('');
        setNewDefinitionAllowClientEntry(false);
        setNewDefinitionFreq('');
        setNewDefinitionDirection('higher');
      }
    }
    loadCatalogItems();
  }, [activeKey]);

  async function refreshList() {
    const data = await storage.getEntities(activeKey);
    data.sort((a, b) => a.name.localeCompare(b.name));
    setItems(data);
    if (onRefresh) onRefresh();
  }

  // Cada cuántas semanas se repite un test (vacío = no es periódico).
  function parseFrequency(raw) {
    const t = String(raw).trim();
    if (!t) return { ok: true, value: null };
    const n = Number(t);
    if (!Number.isInteger(n) || n < 1 || n > MAX_FREQUENCY_WEEKS) return { ok: false };
    return { ok: true, value: n };
  }

  // Añade al catálogo los tests de salto (CMJ, SJ, Abalakov, DJ) en una
  // categoría "Saltos", sin repetir los que ya existan.
  async function handleAddJumpTests() {
    setErrorMsg('');
    try {
      const cats = await storage.getEntities(KEYS.TEST_CATEGORIES);
      let cat = cats.find(c => c.name.trim().toLowerCase() === 'saltos');
      if (!cat) cat = await storage.saveEntity(KEYS.TEST_CATEGORIES, { name: 'Saltos' });
      const defs = await storage.getEntities(KEYS.TEST_DEFINITIONS);
      let added = 0;
      for (const t of JUMP_TESTS) {
        if (defs.some(d => d.name.trim().toLowerCase() === t.name.toLowerCase())) continue;
        await storage.saveEntity(KEYS.TEST_DEFINITIONS, {
          name: t.name, categoryId: String(cat.id), type: 'number', valueType: 'number', unit: 'cm', defaultUnit: 'cm',
          comparisonDirection: 'higher', protocol: t.protocol, isJump: true, allowClientEntry: false, frequencyWeeks: null
        });
        added += 1;
      }
      toast.success(added ? `${added} ${added === 1 ? 'test de salto añadido' : 'tests de salto añadidos'}` : 'Los tests de salto ya están en el catálogo');
      const testCats = await storage.getEntities(KEYS.TEST_CATEGORIES);
      setTestCategories(testCats);
      await refreshList();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  // --- Operaciones CRUD ---
  async function handleAdd(e) {
    e.preventDefault();
    setErrorMsg('');
    const trimmed = newName.trim();
    if (!trimmed) return;

    const payload = { name: trimmed };

    if (isChildCatalog) {
      if (!extraField) {
        setErrorMsg(`Debes seleccionar ${parentLabel === 'Grupo' ? 'un grupo' : 'una categoría'} principal.`);
        return;
      }
      payload.categoryId = String(extraField);
    } else if (activeKey === KEYS.GROUPS) {
      payload.description = extraField.trim();
        } else if (activeKey === KEYS.TEST_DEFINITIONS) {
      if (!newDefinitionCategory) {
        setErrorMsg('Debes seleccionar una categoría de test.');
        return;
      }
      payload.categoryId = String(newDefinitionCategory);
      payload.type = newDefinitionType;
      payload.unit = newDefinitionUnit.trim() || null;
      payload.allowClientEntry = !!newDefinitionAllowClientEntry;
      const f = parseFrequency(newDefinitionFreq);
      if (!f.ok) { setErrorMsg(`Repetir cada: escribe un número de semanas entre 1 y ${MAX_FREQUENCY_WEEKS}, o déjalo vacío.`); return; }
      payload.frequencyWeeks = f.value;
      payload.comparisonDirection = newDefinitionDirection;
    }

    try {
      await storage.saveEntity(activeKey, payload);
      toast.success('Guardado');
      setNewName('');
      if (activeKey === KEYS.GROUPS) setExtraField('');
      await refreshList();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleSaveEdit(id) {
    setErrorMsg('');
    const trimmed = editingName.trim();
    if (!trimmed) return;

    const original = items.find(i => i.id === id);
    if (!original) return;

    const payload = {
      ...original,
      name: trimmed
    };

    if (isChildCatalog) {
      payload.categoryId = String(editingExtra);
    } else if (activeKey === KEYS.GROUPS) {
      payload.description = editingExtra.trim();
        } else if (activeKey === KEYS.TEST_DEFINITIONS) {
      payload.categoryId = String(editingDefinitionCategory);
      payload.type = editingDefinitionType;
      payload.unit = editingDefinitionUnit.trim() || null;
      payload.allowClientEntry = !!editingDefinitionAllowClientEntry;
      const f = parseFrequency(editingDefinitionFreq);
      if (!f.ok) { setErrorMsg(`Repetir cada: escribe un número de semanas entre 1 y ${MAX_FREQUENCY_WEEKS}, o déjalo vacío.`); return; }
      payload.frequencyWeeks = f.value;
      payload.comparisonDirection = editingDefinitionDirection;
    }

    try {
      await storage.saveEntity(activeKey, payload);
      toast.success('Guardado');
      setEditingId(null);
      await refreshList();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  async function handleDelete(id, name) {
    setErrorMsg('');
    
    // Alertas de impacto al entrenador
    let confirmPrompt = `¿Seguro que deseas eliminar "${name}" del catálogo?`;
    
    if (activeKey === KEYS.EX_CATEGORIES || activeKey === KEYS.EX_SUBCATEGORIES) {
      confirmPrompt += `\n* IMPORTANTE: Se bloqueará la acción si algún ejercicio está utilizándolo.`;
    } else if (activeKey === KEYS.TEST_DEFINITIONS) {
      confirmPrompt += `\n* IMPORTANTE: Se bloqueará el borrado si tiene mediciones históricas guardadas.`;
    } else if (activeKey === KEYS.GROUPS || activeKey === KEYS.SUBGROUPS) {
      confirmPrompt += `\n* Los clientes y entrenamientos que lo tengan dejarán de mostrarlo.`;
    } else {
      confirmPrompt += `\n* Los registros de clientes u hojas asociadas se actualizarán a "Sin asignar" (null).`;
    }

    if (!window.confirm(confirmPrompt)) return;

    try {
      await storage.deleteEntity(activeKey, id);
      toast.success('Eliminado');
      await refreshList();
    } catch (err) {
      setErrorMsg(err.message);
    }
  }

  // Las subcategorías se agrupan por su categoría (categorías en orden
  // alfabético, "Sin categoría" al final) y, dentro de cada grupo, por nombre.
  const subcatGroupName = item => parentItems.find(c => c.id === item.categoryId)?.name || '';
  const displayItems = isChildCatalog
    ? [...items].sort((a, b) => {
        const ga = subcatGroupName(a);
        const gb = subcatGroupName(b);
        if (ga !== gb) {
          if (!ga) return 1;
          if (!gb) return -1;
          return ga.localeCompare(gb);
        }
        return a.name.localeCompare(b.name);
      })
    : items;

  const content = (
      <>
        <div className="gc__header">
          <h2 className="gc__title">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>
            </svg>
            {title}
          </h2>
          {!inline && <button className="gc__close" onClick={onClose} aria-label="Cerrar">✕</button>}
        </div>

        {/* Pestañas de Catálogos */}
        <div className="gc__tabs-container">
          {catalogsToShow.map(c => (
            <button
              key={c.key}
              className={`gc__tab-btn ${activeKey === c.key ? 'gc__tab-btn--active' : ''}`}
              onClick={() => setActiveKey(c.key)}
              aria-pressed={activeKey === c.key}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="gc__body">
          
          {errorMsg && (
            <div className="gc__alert" style={{ background: 'var(--red-soft)', borderColor: 'var(--red-line)', color: 'var(--red-text)' }}>
              <strong>Error de Integridad:</strong> {errorMsg}
            </div>
          )}

          {/* Listado de Entidades del Catálogo Seleccionado */}
          <div>
            <p className="el__cat-section-label" style={{ marginBottom: '8px' }}>
              Registros en "{ALL_CATALOGS.find(c => c.key === activeKey)?.label}" ({items.length})
            </p>
            {items.length === 0 ? (
              <p style={{ fontSize: '0.8125rem', color: 'var(--gray-400)', padding: '16px', textAlign: 'center', background: 'var(--off-white)', borderRadius: 'var(--radius-sm)' }}>
                No hay elementos registrados en este catálogo.
              </p>
            ) : (
              <ul className="gc__entity-list" role="list">
                {displayItems.map((item, idx) => {
                  const isEditing = editingId === item.id;

                  // Encabezado de categoría al empezar cada grupo de subcategorías
                  const isSubcats = isChildCatalog;
                  const groupName = isSubcats ? (subcatGroupName(item) || (parentLabel === 'Grupo' ? 'Sin grupo' : 'Sin categoría')) : null;
                  const showGroupHeader = isSubcats && (idx === 0 || subcatGroupName(displayItems[idx - 1]) !== subcatGroupName(item));

                  // Obtener detalles extras para la visualización
                  let subDetail = '';
                  if (activeKey === KEYS.GROUPS && item.description) {
                    subDetail = item.description;
                                    } else if (activeKey === KEYS.TEST_DEFINITIONS) {
                    const catName = testCategories.find(c => c.id === item.categoryId)?.name || 'Sin categoría';
                    subDetail = `Categoría: ${catName} | Tipo: ${item.type} ${item.unit ? `(${item.unit})` : ''} | ${item.allowClientEntry ? '🔓 Auto-registro' : '🔒 Coach only'}${item.frequencyWeeks ? ` | Cada ${item.frequencyWeeks} sem.` : ''}`;
                  }

                  return (
                    <Fragment key={item.id}>
                    {showGroupHeader && (
                      <li className="gc__group-header" role="presentation">{groupName}</li>
                    )}
                    <li className="gc__entity-item">
                      {isEditing ? (
                        /* Modo Edición Inline */
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                              type="text"
                              className="el__input"
                              style={{ height: '36px' }}
                              value={editingName}
                              onChange={e => setEditingName(e.target.value)}
                              required
                            />
                            <button className="el__btn el__btn--primary" style={{ padding: '0 12px', height: '36px' }} onClick={() => handleSaveEdit(item.id)}>
                              Guardar
                            </button>
                            <button className="el__btn el__btn--ghost" style={{ padding: '0 12px', height: '36px' }} onClick={() => setEditingId(null)}>
                              Cancelar
                            </button>
                          </div>

                          {/* Inputs adicionales de edición si aplica */}
                          {isChildCatalog && (
                            <div className="el__field">
                              <label className="el__label" style={{ fontSize: '0.7rem' }}>{parentFieldLabel}</label>
                              <select
                                className="el__input el__input--select"
                                value={editingExtra}
                                onChange={e => setEditingExtra(e.target.value)}
                              >
                                {parentItems.map(c => (
                                  <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                              </select>
                            </div>
                          )}

                          {activeKey === KEYS.GROUPS && (
                            <input
                              type="text"
                              className="el__input"
                              placeholder="Descripción opcional..."
                              value={editingExtra}
                              onChange={e => setEditingExtra(e.target.value)}
                            />
                          )}

                          {activeKey === KEYS.TEST_DEFINITIONS && (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px', marginTop: '8px' }}>
                              <div className="el__field" style={{ margin: 0 }}>
                                <label className="el__label" style={{ fontSize: '0.7rem' }}>Categoría de test</label>
                                <select
                                  className="el__input el__input--select"
                                  value={editingDefinitionCategory}
                                  onChange={e => setEditingDefinitionCategory(e.target.value)}
                                >
                                  {testCategories.map(c => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div className="el__field" style={{ margin: 0 }}>
                                <label className="el__label" style={{ fontSize: '0.7rem' }}>Tipo de resultado</label>
                                <select
                                  className="el__input el__input--select"
                                  value={editingDefinitionType}
                                  onChange={e => setEditingDefinitionType(e.target.value)}
                                >
                                  <option value="number">Numérico (number)</option>
                                  <option value="time">Tiempo (time)</option>
                                  <option value="text">Texto (text)</option>
                                  <option value="boolean">Verdadero / Falso (boolean)</option>
                                </select>
                              </div>
                              <div className="el__field" style={{ margin: 0 }}>
                                <label className="el__label" style={{ fontSize: '0.7rem' }}>Unidad (opcional)</label>
                                <input
                                  type="text"
                                  className="el__input"
                                  style={{ height: '36px' }}
                                  placeholder="ej. kg, cm"
                                  value={editingDefinitionUnit}
                                  onChange={e => setEditingDefinitionUnit(e.target.value)}
                                />
                              </div>
                              <div className="el__field" style={{ margin: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.7rem', cursor: 'pointer', margin: 0 }}>
                                  <input
                                    type="checkbox"
                                    checked={editingDefinitionAllowClientEntry}
                                    onChange={e => setEditingDefinitionAllowClientEntry(e.target.checked)}
                                  />
                                  Auto-registro
                                </label>
                              </div>
                              <div className="el__field" style={{ margin: 0 }}>
                                <label className="el__label" style={{ fontSize: '0.7rem' }} htmlFor="gc-edit-freq">Repetir cada (semanas)</label>
                                <input id="gc-edit-freq" type="number" min="1" max={MAX_FREQUENCY_WEEKS} inputMode="numeric" className="el__input" style={{ height: '36px' }}
                                  placeholder="no se repite" value={editingDefinitionFreq} onChange={e => setEditingDefinitionFreq(e.target.value)} />
                              </div>
                        <div className="el__field" style={{ margin: 0 }}>
                          <label className="el__label" htmlFor="gc-edit-dir">Mejor si…</label>
                          <select id="gc-edit-dir" className="el__input el__input--select" value={editingDefinitionDirection} onChange={e => setEditingDefinitionDirection(e.target.value)}>
                            <option value="higher">Sube (más es mejor)</option>
                            <option value="lower">Baja (menos es mejor)</option>
                            <option value="neutral">Sin preferencia</option>
                          </select>
                        </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        /* Modo Lectura */
                        <>
                          <div className="gc__entity-name-wrap">
                            <span className="gc__entity-name">{item.name}</span>
                            {subDetail && <span className="gc__entity-meta">{subDetail}</span>}
                          </div>
                          <div className="gc__entity-actions">
                            <button
                              className="gc__action-btn gc__action-btn--edit"
                              onClick={() => {
                                setEditingId(item.id);
                                setEditingName(item.name);
                                setEditingExtra(
                                  isChildCatalog
                                    ? String(item.categoryId)
                                    : activeKey === KEYS.GROUPS
                                    ? item.description || ''
                                    : ''
                                );
                                if (activeKey === KEYS.TEST_DEFINITIONS) {
                                  setEditingDefinitionCategory(String(item.categoryId));
                                  setEditingDefinitionType(item.type);
                                  setEditingDefinitionUnit(item.unit || '');
                                  setEditingDefinitionAllowClientEntry(!!item.allowClientEntry);
                                  setEditingDefinitionFreq(item.frequencyWeeks ? String(item.frequencyWeeks) : '');
                                  setEditingDefinitionDirection(item.comparisonDirection || 'higher');
                                }
                              }}
                            >
                              Editar
                            </button>
                            <button className="gc__action-btn gc__action-btn--delete" onClick={() => handleDelete(item.id, item.name)}>
                              Borrar
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                    </Fragment>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Formulario de Inserción */}
          {!editingId && (
            <form onSubmit={handleAdd} className="gc__add-form">
              <h3 className="gc__add-title">Añadir registro nuevo</h3>
              
              <div className="el__field">
                <label className="el__label">Nombre del registro *</label>
                <input
                  type="text"
                  className="el__input"
                  placeholder="Escribe el nombre aquí..."
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  required
                />
              </div>

              {/* Campos condicionales para subformularios */}
              {isChildCatalog && (
                <div className="el__field">
                  <label className="el__label">{parentFieldLabel} *</label>
                  <select
                    className="el__input el__input--select"
                    value={extraField}
                    onChange={e => setExtraField(e.target.value)}
                  >
                    {parentItems.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {activeKey === KEYS.GROUPS && (
                <div className="el__field">
                  <label className="el__label">Descripción opcional</label>
                  <input
                    type="text"
                    className="el__input"
                    placeholder="ej. Sesión para atletas de campo"
                    value={extraField}
                    onChange={e => setExtraField(e.target.value)}
                  />
                </div>
              )}

              {activeKey === KEYS.TEST_DEFINITIONS && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginTop: '10px', width: '100%' }}>
                  <div className="el__field" style={{ margin: 0 }}>
                    <label className="el__label">Categoría del test *</label>
                    <select
                      className="el__input el__input--select"
                      value={newDefinitionCategory}
                      onChange={e => setNewDefinitionCategory(e.target.value)}
                    >
                      {testCategories.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="el__field" style={{ margin: 0 }}>
                    <label className="el__label">Tipo de resultado *</label>
                    <select
                      className="el__input el__input--select"
                      value={newDefinitionType}
                      onChange={e => setNewDefinitionType(e.target.value)}
                    >
                      <option value="number">Numérico (number)</option>
                      <option value="time">Tiempo (time)</option>
                      <option value="text">Texto (text)</option>
                      <option value="boolean">Verdadero / Falso (boolean)</option>
                    </select>
                  </div>
                  <div className="el__field" style={{ margin: 0 }}>
                    <label className="el__label">Unidad de medida</label>
                    <input
                      type="text"
                      className="el__input"
                      placeholder="ej. kg, s, cm"
                      value={newDefinitionUnit}
                      onChange={e => setNewDefinitionUnit(e.target.value)}
                    />
                  </div>
                  <div className="el__field" style={{ margin: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', cursor: 'pointer', margin: 0 }}>
                      <input
                        type="checkbox"
                        checked={newDefinitionAllowClientEntry}
                        onChange={e => setNewDefinitionAllowClientEntry(e.target.checked)}
                      />
                      Auto-registro
                    </label>
                  </div>
                  <div className="el__field" style={{ margin: 0 }}>
                    <label className="el__label" htmlFor="gc-new-freq">Repetir cada (semanas)</label>
                    <input id="gc-new-freq" type="number" min="1" max={MAX_FREQUENCY_WEEKS} inputMode="numeric" className="el__input"
                      placeholder="no se repite" value={newDefinitionFreq} onChange={e => setNewDefinitionFreq(e.target.value)} />
                  </div>
                  <div className="el__field" style={{ margin: 0 }}>
                    <label className="el__label" htmlFor="gc-new-dir">Mejor si…</label>
                    <select id="gc-new-dir" className="el__input el__input--select" value={newDefinitionDirection} onChange={e => setNewDefinitionDirection(e.target.value)}>
                      <option value="higher">Sube (más es mejor)</option>
                      <option value="lower">Baja (menos es mejor)</option>
                      <option value="neutral">Sin preferencia</option>
                    </select>
                  </div>
                </div>
              )}

              {activeKey === KEYS.TEST_DEFINITIONS && (
                <button type="button" className="el__btn el__btn--ghost" style={{ alignSelf: 'flex-start' }} onClick={handleAddJumpTests}>
                  Añadir tests de salto (CMJ, SJ, Abalakov, DJ)
                </button>
              )}

              <button type="submit" className="el__btn el__btn--primary" style={{ alignSelf: 'flex-end' }}>
                Añadir al catálogo
              </button>
            </form>
          )}

        </div>
      </>
  );

  if (inline) {
    return <div className="gc__modal gc__modal--inline">{content}</div>;
  }

  return (
    <div className="gc__modal-overlay" role="dialog" aria-modal="true" {...overlayCloseProps(() => onClose())}>
      <div className="gc__modal modal--wide" onClick={e => e.stopPropagation()}>
        {content}
      </div>
    </div>
  );
}
