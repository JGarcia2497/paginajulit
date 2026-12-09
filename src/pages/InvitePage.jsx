import { useState } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthProvider';
import { functionsService } from '../services/functionsService';
import { AuthLayout } from '../components/layout/AuthLayout';
import { Button } from '../components/ui/Button';
import { withToken } from '../utils/invite';
import './Auth.css';

export default function InvitePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const navigate = useNavigate();
  const { currentUser, userProfile, logout } = useAuth();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const isStaff = userProfile?.role === 'owner' || userProfile?.role === 'coach';

  async function handleConsumeInvite() {
    if (!token || !currentUser) return;

    setLoading(true);
    setError('');
    try {
      await functionsService.call('consumeInvite', { token });
      setSuccess(true);
      // El perfil (users/{uid}) se actualiza en vivo con el rol de cliente
      // y su ficha; "/" lleva al portal del deportista.
      setTimeout(() => navigate('/', { replace: true }), 1500);
    } catch (err) {
      console.error(err);
      setError(err.message || 'Error al procesar la invitación');
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <AuthLayout title="Invitación no válida" error="El enlace de invitación no es válido o está incompleto.">
        <div className="auth-links">
          <Link to="/login" className="auth-link">Ir a iniciar sesión</Link>
        </div>
      </AuthLayout>
    );
  }

  if (success) {
    return (
      <AuthLayout title="¡Invitación aceptada!" message="Cuenta vinculada correctamente. Entrando en tu portal..." />
    );
  }

  if (!currentUser) {
    return (
      <AuthLayout
        title="Has recibido una invitación"
        subtitle="Crea tu cuenta (o inicia sesión si ya tienes una) para acceder a tu plan de entrenamiento."
      >
        <div className="auth-form">
          <Button onClick={() => navigate(withToken('/register', token))}>Crear cuenta</Button>
        </div>
        <div className="auth-links">
          ¿Ya tienes una cuenta?
          <Link to={withToken('/login', token)} className="auth-link">Iniciar sesión</Link>
        </div>
      </AuthLayout>
    );
  }

  if (isStaff) {
    return (
      <AuthLayout
        title="Invitación de deportista"
        subtitle={`Has iniciado sesión como ${currentUser.email}, que es una cuenta de entrenador. Cierra sesión y abre el enlace con la cuenta del deportista.`}
      >
        <div className="auth-form">
          <Button onClick={logout}>Cerrar sesión</Button>
        </div>
        <div className="auth-links">
          <Link to="/" className="auth-link">Volver a la app</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Has recibido una invitación"
      subtitle="Acepta la invitación para vincular esta cuenta a tu ficha de deportista."
      error={error}
    >
      <p className="auth-subtitle" style={{ textAlign: 'center' }}>
        Conectado como <strong>{currentUser.email}</strong>
      </p>
      <div className="auth-form">
        <Button onClick={handleConsumeInvite} loading={loading}>Aceptar invitación</Button>
      </div>
      <div className="auth-links">
        ¿No es tu cuenta?
        <button type="button" className="auth-link" style={{ background: 'none', border: 0, cursor: 'pointer', font: 'inherit' }} onClick={logout}>
          Cerrar sesión
        </button>
      </div>
    </AuthLayout>
  );
}
