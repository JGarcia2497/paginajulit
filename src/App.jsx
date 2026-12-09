import { lazy, Suspense } from 'react';
import Navbar from './components/Navbar';
import { Spinner } from './components/ui/Spinner';
import { sessionService } from './services/session';
import { confirmDiscardUnsaved } from './utils/unsavedChanges';
import ErrorBoundary from './components/ErrorBoundary';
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
const WorkoutManager = lazy(() => import('./components/WorkoutManager'));
const GlobalCalendar = lazy(() => import('./components/GlobalCalendar'));
const UserManager = lazy(() => import('./components/UserManager'));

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

  // "/coach/workouts" -> "workouts"; "/coach" (sin sufijo) -> ''
  const activeTab = location.pathname.split('/')[2] || '';

  // Cambiar de pestaña o cerrar sesión desmonta el constructor abierto:
  // si tiene cambios sin guardar, se pide confirmación antes.
  const handleTabChange = (tabId) => {
    if (tabId === activeTab) return;
    if (!confirmDiscardUnsaved()) return;
    navigate(`/coach/${tabId}`);
  };

  const handleLogout = () => {
    if (confirmDiscardUnsaved()) logout();
  };

  return (
    <div className="app">
      <Navbar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        role={userProfile?.role || 'coach'}
        onLogout={handleLogout}
      />

      <main className="app__main">
        <ErrorBoundary resetKey={activeTab}>
        <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route index element={<Navigate to="clients" replace />} />
          <Route path="clients" element={<ClientManager key="clients" />} />
          <Route path="library" element={<ExerciseLibrary key="library" />} />
          <Route path="workouts" element={<WorkoutManager key="workouts" />} />
          <Route path="schedule" element={<GlobalCalendar key="schedule" />} />
          <Route path="users" element={<UserManager key="users" />} />
          <Route path="*" element={<Navigate to="clients" replace />} />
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
