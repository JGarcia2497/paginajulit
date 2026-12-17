import { useSearchParams } from 'react-router-dom';
import { KEYS } from '../../services/storage';
import GlobalCatalogModal from '../GlobalCatalogModal';
import ExerciseCategoryManager from '../ExerciseCategoryManager';
import ClientGroupManager from '../ClientGroupManager';
import HolidayCatalog from './HolidayCatalog';
import CheckinTemplateEditor from './CheckinTemplateEditor';
import MessageTemplatesEditor from './MessageTemplatesEditor';
import { CATALOG_SECTIONS } from '../../utils/catalogLinks';

// Qué catálogos se gestionan en cada apartado. Las "etiquetas" de los
// entrenamientos son los grupos y subgrupos (ver utils/clientGroups.js).
const SECTION_KEYS = {
  ejercicios: [KEYS.EX_CATEGORIES, KEYS.EX_SUBCATEGORIES],
  tests: [KEYS.TEST_CATEGORIES, KEYS.TEST_DEFINITIONS],
  grupos: [KEYS.GROUPS, KEYS.SUBGROUPS],
  festivos: [],
  checkin: [],
  mensajes: [],
};

const SECTION_HELP = {
  ejercicios: 'Categorías y subcategorías para ordenar y filtrar la librería de ejercicios.',
  tests: 'Categorías de tests y los tests que se registran en la valoración de cada deportista.',
  grupos: 'Grupos y subgrupos de deportistas. También sirven de etiquetas para los entrenamientos y programas.',
  mensajes: 'Textos de los botones WhatsApp y Email. La web solo abre el mensaje escrito: no envía nada sola.',
  checkin: 'Las preguntas del check-in semanal que ve el deportista en su portal. Las escalas de bienestar forman la primera pantalla.',
};

export default function CatalogSettings() {
  const [params, setParams] = useSearchParams();
  const section = SECTION_KEYS[params.get('catalogo')] ? params.get('catalogo') : 'ejercicios';

  return (
    <div className="settings__panel">
      <p className="settings__panel-help">Listas que usas en el resto de la web. Los cambios se ven al momento en todas las pantallas.</p>

      <div className="settings__segmented" role="group" aria-label="Catálogo">
        {Object.entries(CATALOG_SECTIONS).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`settings__segment ${section === id ? 'settings__segment--active' : ''}`}
            aria-pressed={section === id}
            onClick={() => setParams({ catalogo: id }, { replace: true })}
          >
            {label}
          </button>
        ))}
      </div>
      {SECTION_HELP[section] && <p className="settings__panel-help">{SECTION_HELP[section]}</p>}

      {section === 'festivos' ? (
        <HolidayCatalog />
      ) : section === 'mensajes' ? (
        <MessageTemplatesEditor />
      ) : section === 'checkin' ? (
        <CheckinTemplateEditor />
      ) : section === 'grupos' ? (
        // El mismo componente que "Organizar grupos" en Clientes.
        <ClientGroupManager inline />
      ) : section === 'ejercicios' ? (
        // La misma ventana de Categorías que se abre desde Ejercicios.
        <ExerciseCategoryManager inline />
      ) : (
      <GlobalCatalogModal
        key={section}
        inline
        contextKeys={SECTION_KEYS[section]}
        initialActiveKey={SECTION_KEYS[section][0]}
        title={CATALOG_SECTIONS[section]}
      />
      )}
    </div>
  );
}
