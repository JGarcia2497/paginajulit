import { Component } from 'react';
import './ErrorBoundary.css';

/**
 * Si un componente falla al pintarse, React desmonta toda la app y deja la
 * pantalla en blanco. Esto lo captura y muestra un aviso con "Recargar".
 * Va en dos niveles: alrededor de toda la app (main.jsx) y alrededor del
 * contenido de cada pestaña (App.jsx), para que un fallo en una pestaña no
 * se lleve por delante la barra de navegación.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, resetKey: props.resetKey };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  // Al cambiar de pestaña (resetKey) se vuelve a intentar.
  static getDerivedStateFromProps(props, state) {
    if (props.resetKey !== state.resetKey) {
      return { error: null, resetKey: props.resetKey };
    }
    return null;
  }

  componentDidCatch(error, info) {
    console.error('Error de la interfaz:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className={`error-boundary ${this.props.fullScreen ? 'error-boundary--full' : ''}`} role="alert">
        <div className="error-boundary__card">
          <h2 className="error-boundary__title">Algo ha fallado</h2>
          <p className="error-boundary__text">
            Esta pantalla ha tenido un error inesperado. Recarga la página para seguir;
            lo que ya habías guardado no se pierde.
          </p>
          <button type="button" className="error-boundary__btn" onClick={() => window.location.reload()}>
            Recargar
          </button>
        </div>
      </div>
    );
  }
}
