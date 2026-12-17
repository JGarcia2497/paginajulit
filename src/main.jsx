import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
// Estilos compartidos: las clases "el__" (botones, campos, modales) y "cm__"
// (cabeceras y tarjetas) se usan en casi todas las pantallas, pero viven en
// estos dos archivos. Con la carga por pestaña (React.lazy) solo llegaban al
// abrir Ejercicios o Clientes, y si se entraba directo a otra pestaña (p. ej.
// Hoy → Entrenamientos) esa pantalla salía sin estilos.
import './components/ExerciseLibrary.css'
import './components/ClientManager.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import Toaster from './components/Toaster.jsx'
import NotifyAssignedHost from './components/NotifyAssignedHost.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary fullScreen>
      <HashRouter>
        <App />
        <NotifyAssignedHost />
      </HashRouter>
      <Toaster />
    </ErrorBoundary>
  </StrictMode>,
)
