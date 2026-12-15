import { lazy } from 'react';
import { Routes, Route, Navigate, NavLink, useLocation } from 'react-router-dom';
import { UserCog, UserRound, Tags } from 'lucide-react';
import { useAuth } from '../../contexts/AuthProvider';
import ProfileSettings from './ProfileSettings';
import CatalogSettings from './CatalogSettings';
import PageHeader from '../ui/PageHeader';
import './Settings.css';

const UserManager = lazy(() => import('../UserManager'));

/* Ajustes: Usuarios y roles (solo owner), Mi perfil y Catálogos.
   Cada sección tiene su ruta (/coach/settings/users, /profile, /catalogs). */
export default function SettingsPage() {
  const { userProfile } = useAuth();
  const isOwner = userProfile?.role === 'owner';

  const home = isOwner ? '/coach/settings/users' : '/coach/settings/profile';

  const sections = [
    ...(isOwner ? [{ id: 'users', label: 'Usuarios y roles', Icon: UserCog, help: 'Quién entra en la web y con qué permisos' }] : []),
    { id: 'profile', label: 'Mi perfil', Icon: UserRound, help: 'Tu nombre, tu foto y tu contraseña' },
    { id: 'catalogs', label: 'Catálogos', Icon: Tags, help: 'Categorías de ejercicios, tests, grupos, festivos y check-in' },
  ];
  const { pathname } = useLocation();
  const current = sections.find(s => pathname.startsWith(`/coach/settings/${s.id}`));

  return (
    <section className="settings" aria-labelledby="settings-title">
      <PageHeader
        title={current ? current.label : 'Ajustes'}
        titleId="settings-title"
        subtitle={current ? `Ajustes · ${current.help}` : undefined}
      />

      <div className="settings__layout">
        <nav className="settings__nav" aria-label="Secciones de Ajustes">
          {sections.map(({ id, label, Icon }) => (
            <NavLink
              key={id}
              to={`/coach/settings/${id}`}
              className={({ isActive }) => `settings__nav-item ${isActive ? 'settings__nav-item--active' : ''}`}
            >
              <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="settings__content">
          <Routes>
            <Route index element={<Navigate to={home} replace />} />
            <Route path="users" element={isOwner ? <UserManager /> : <Navigate to="/coach/settings/profile" replace />} />
            <Route path="profile" element={<ProfileSettings />} />
            <Route path="catalogs" element={<CatalogSettings />} />
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
        </div>
      </div>
    </section>
  );
}
