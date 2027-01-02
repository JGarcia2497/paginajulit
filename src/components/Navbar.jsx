import { useState, useEffect, useRef } from 'react';
import { House, Users, CalendarDays, Dumbbell, Library, Settings, Ellipsis, LogOut, X, Sun, Moon } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import './Navbar.css';
import { useBackClose } from '../hooks/useBackClose';

// Orden del menú. "short" es la etiqueta de la barra inferior del móvil.
// "mobile: 'more'" va dentro del botón "Más" en vez de en la barra.
export const NAV_TABS = [
  { id: 'today',    label: 'Hoy',            short: 'Hoy',      Icon: House },
  { id: 'clients',  label: 'Clientes',       short: 'Clientes', Icon: Users },
  { id: 'schedule', label: 'Agenda',         short: 'Agenda',   Icon: CalendarDays },
  { id: 'workouts', label: 'Entrenamientos', short: 'Entrenos', Icon: Dumbbell },
  { id: 'exercises', label: 'Ejercicios',    short: 'Ejercicios', Icon: Library, mobile: 'more' },
  { id: 'settings', label: 'Ajustes',        short: 'Ajustes',  Icon: Settings, mobile: 'more' },
];

function Avatar({ profile }) {
  const name = profile?.fullName || profile?.email || '';
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  if (profile?.photoDataUrl) {
    return <img className="navbar__avatar" src={profile.photoDataUrl} alt="" width="28" height="28" />;
  }
  return <span className="navbar__avatar navbar__avatar--initial" aria-hidden="true">{initial}</span>;
}

export default function Navbar({ activeTab, onTabChange, onLogout, profile }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const { theme, setPref } = useTheme();
  const moreRef = useRef(null);

  const barTabs = NAV_TABS.filter(t => t.mobile !== 'more');
  const moreTabs = NAV_TABS.filter(t => t.mobile === 'more');
  const moreActive = moreTabs.some(t => t.id === activeTab);

  // Cerrar "Más" con Escape y devolver el foco al botón.
  useEffect(() => {
    if (!moreOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        moreRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [moreOpen]);

  useBackClose(() => setMoreOpen(false), moreOpen);

  const go = (tabId) => {
    setMoreOpen(false);
    onTabChange(tabId);
  };

  return (
    <>
    <nav className="navbar" aria-label="Menú principal">

      {/* ── Logo (vuelve a Hoy) ── */}
      <button
        type="button"
        className="navbar__brand"
        onClick={() => go('today')}
        aria-label="Ir a Hoy"
      >
        <div className="navbar__logo-mark">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"
              fill="var(--accent)"
              stroke="var(--accent)"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <span className="navbar__brand-name">Julit</span>
      </button>

      {/* ── Pestañas (escritorio y tablet) ── */}
      <ul className="navbar__tabs">
        {NAV_TABS.map(({ id, label, Icon }) => (
          <li key={id}>
            <button
              type="button"
              className={`navbar__tab ${activeTab === id ? 'navbar__tab--active' : ''}`}
              onClick={() => go(id)}
              aria-current={activeTab === id ? 'page' : undefined}
              title={label}
            >
              <Icon className="navbar__tab-icon" size={16} strokeWidth={1.75} aria-hidden="true" />
              <span className="navbar__tab-label">{label}</span>
            </button>
          </li>
        ))}
      </ul>

      {/* ── Perfil (abre Ajustes → Mi perfil) y cerrar sesión ── */}
      <div className="navbar__actions">
        <button
          type="button"
          className="navbar__profile-btn"
          onClick={() => onTabChange('settings/profile')}
          aria-label="Mi perfil"
          title={profile?.fullName || profile?.email || 'Mi perfil'}
        >
          <Avatar profile={profile} />
        </button>
        <button
          type="button"
          className="navbar__logout-btn"
          onClick={() => setPref(theme === 'dark' ? 'light' : 'dark')}
          aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          title={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
        >
          {theme === 'dark'
            ? <Sun size={16} strokeWidth={1.75} aria-hidden="true" />
            : <Moon size={16} strokeWidth={1.75} aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="navbar__logout-btn"
          onClick={onLogout}
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
        >
          <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </nav>

    {/* ── Barra inferior (móvil): Hoy, Clientes, Agenda, Entrenos y Más ── */}
    <nav className="bottombar" aria-label="Menú principal (móvil)">
      <ul className="bottombar__list">
        {barTabs.map(({ id, short, Icon }) => (
          <li key={id}>
            <button
              type="button"
              className={`bottombar__btn ${activeTab === id ? 'bottombar__btn--active' : ''}`}
              onClick={() => go(id)}
              aria-current={activeTab === id ? 'page' : undefined}
            >
              <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
              <span>{short}</span>
            </button>
          </li>
        ))}
        <li>
          <button
            ref={moreRef}
            type="button"
            className={`bottombar__btn ${moreActive || moreOpen ? 'bottombar__btn--active' : ''}`}
            onClick={() => setMoreOpen(o => !o)}
            aria-expanded={moreOpen}
            aria-controls="bottombar-more"
          >
            <Ellipsis size={22} strokeWidth={1.75} aria-hidden="true" />
            <span>Más</span>
          </button>
        </li>
      </ul>
    </nav>

    {/* Hoja "Más" (móvil). Fuera de los <nav>: su backdrop-filter haría de
        bloque contenedor de los position:fixed. */}
    {moreOpen && (
      <>
        <div className="bottombar__overlay" onClick={() => setMoreOpen(false)} aria-hidden="true" />
        <div id="bottombar-more" className="bottombar__sheet" role="menu" aria-label="Más opciones">
          <div className="bottombar__sheet-head">
            <span>Más</span>
            <button type="button" className="bottombar__sheet-close" onClick={() => setMoreOpen(false)} aria-label="Cerrar">
              <X size={20} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          {moreTabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="menuitem"
              className={`bottombar__sheet-item ${activeTab === id ? 'bottombar__sheet-item--active' : ''}`}
              onClick={() => go(id)}
              autoFocus={id === moreTabs[0].id}
            >
              <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
          <div className="bottombar__sheet-divider" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="bottombar__sheet-item"
            onClick={() => setPref(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <Sun size={20} strokeWidth={1.75} aria-hidden="true" /> : <Moon size={20} strokeWidth={1.75} aria-hidden="true" />}
            <span>{theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="bottombar__sheet-item bottombar__sheet-item--logout"
            onClick={() => { setMoreOpen(false); onLogout(); }}
          >
            <LogOut size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </>
    )}
    </>
  );
}
