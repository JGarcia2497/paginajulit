import { lazy, Suspense, useEffect } from 'react';
import Navbar from './components/Navbar';
import { Spinner } from './components/ui/Spinner';
import { sessionService } from './services/session';
import { confirmDiscardUnsaved } from './utils/unsavedChanges';
import ErrorBoundary from './components/ErrorBoundary';
import { syncTeamsOnOpen } from './services/teamSync';
import { useThemeSync } from './hooks/useTheme';
import { useBrowserBack } from './hooks/useBrowserBack';
import { clearViewState } from './hooks/useViewState';
import './App.css';

import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthProvider';
import { ProtectedRoute, CoachRoute, ClientRoute } from './components/RoleRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import InvitePage from './pages/InvitePage';

// Cada rol y cada pestaña se descargan solo cuando se abren: el deportista
// no baja el constructor, la agenda ni la gestión de usuarios, y el
// entrenador no baja el portal del deportista.
const ClientPortal = lazy(() => import('./components/ClientPortal'));
const ClientManager = lazy(() => import('./components/ClientManager'));
const ExerciseLibrary = lazy(() => import('./components/ExerciseLibrary'));
const TrainingSection = lazy(() => import('./components/TrainingSection'));
const GlobalCalendar = lazy(() => import('./components/GlobalCalendar'));
const SettingsPage = lazy(() => import('./components/settings/SettingsPage'));
const TodayDashboard = lazy(() => import('./components/today/TodayDashboard'));

function PageLoader() {
  return (
    <div className="app__page-loader" role="status" aria-live="polite">
      <Spinner size={28} />
      <span className="sr-only">Cargando…</span>
    </div>
  );
}

/* ─── ClientPortalLayout ───────────────────────────────────────────────────*/
function ClientPortalLayout() {
  return (
    <div className="app app--client">
      <main className="app__main">
        <ErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <ClientPortal />
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}

/* ─── CoachAppLayout ───────────────────────────────────────────────────
   Cada pestaña vive en su propia URL (/coach/clients, /coach/workouts...)
   en vez de en un estado local: antes cambiar de pestaña no dejaba rastro
   en el historial del navegador, así que el botón "atrás" se saltaba toda
   la app entera y sacaba directamente a lo que hubiera antes de entrar
   (Google, el login...). Con rutas de verdad, cada clic en una pestaña
   añade una entrada al historial y "atrás" va deshaciendo la navegación
   dentro de la app, como en cualquier web normal. */
function CoachAppLayout() {
  const { userProfile, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  useBrowserBack();

  // Al abrir la web: quien haya entrado en un equipo (también por invitación)
  // recibe lo que le toca.
  useEffect(() => { if (userProfile) syncTeamsOnOpen(); }, [userProfile]);

  // "/coach/workouts/programs" -> "workouts"; "/coach" (sin sufijo) -> ''
  const activeTab = location.pathname.split('/')[2] || '';

  // tabId puede llevar subruta ("settings/profile"). Si hay cambios sin
  // guardar, la confirmación la pide useBrowserBack al cambiar de ruta.
  const handleTabChange = (tabId) => {
    if (tabId === activeTab) return;
    navigate(`/coach/${tabId}`);
  };

  const handleLogout = () => {
    if (!confirmDiscardUnsaved()) return;
    clearViewState();
    logout();
  };

  return (
    <div className="app">
      <Navbar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        onLogout={handleLogout}
        profile={userProfile}
      />

      <main className="app__main">
        <ErrorBoundary resetKey={activeTab}>
        <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route index element={<Navigate to="/coach/today" replace />} />
          <Route path="today" element={<TodayDashboard key="today" />} />
          <Route path="clients" element={<ClientManager key="clients" />} />
          <Route path="schedule" element={<GlobalCalendar key="schedule" />} />
          <Route path="workouts/*" element={<TrainingSection key="workouts" />} />
          <Route path="exercises" element={<ExerciseLibrary key="exercises" />} />
          <Route path="settings/*" element={<SettingsPage key="settings" />} />
          {/* Rutas antiguas */}
          <Route path="library" element={<Navigate to="/coach/exercises" replace />} />
          <Route path="users" element={<Navigate to="/coach/settings/users" replace />} />
          <Route path="*" element={<Navigate to="/coach/today" replace />} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}

// Redirector root inteligente
function RootRedirector() {
  const { userProfile } = useAuth();
  const role = sessionService.getRole() || userProfile?.role;
  if (role === 'client') return <Navigate to="/client" replace />;
  return <Navigate to="/coach" replace />;
}

export default function App() {
  useThemeSync();
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/invite" element={<InvitePage />} />
        
        {/* Rutas Privadas */}
        <Route path="/" element={<ProtectedRoute><RootRedirector /></ProtectedRoute>} />
        <Route path="/client/*" element={<ProtectedRoute><ClientRoute><ClientPortalLayout /></ClientRoute></ProtectedRoute>} />
        <Route path="/coach/*" element={<ProtectedRoute><CoachRoute><CoachAppLayout /></CoachRoute></ProtectedRoute>} />
      </Routes>
    </AuthProvider>
  );
}
