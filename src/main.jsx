import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createHashRouter, RouterProvider } from 'react-router-dom'
import './index.css'
// Estilos compartidos: las clases "el__" (botones, campos, modales) y "cm__"
// (cabeceras y tarjetas) se usan en casi todas las pantallas, pero viven en
// estos dos archivos. Con la carga por pestaña (React.lazy) solo llegaban al
// abrir Ejercicios o Clientes, y si se entraba directo a otra pestaña (p. ej.
// Hoy → Entrenamientos) esa pantalla salía sin estilos.
import './components/ExerciseLibrary.css'
import './components/ClientManager.css'
import { labelHistoryEntries, trackHistory } from './utils/navHistory'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import Toaster from './components/Toaster.jsx'
import NotifyAssignedHost from './components/NotifyAssignedHost.jsx'

// Router "de datos" con una sola ruta (las de verdad están en App.jsx): es el
// que permite frenar el botón atrás con cambios sin guardar (useBlocker).
labelHistoryEntries();
const router = createHashRouter([{
  path: '*',
  element: (
    <ErrorBoundary fullScreen>
      <App />
      <NotifyAssignedHost />
    </ErrorBoundary>
  ),
}]);
trackHistory(router);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary fullScreen>
      <RouterProvider router={router} />
      <Toaster />
    </ErrorBoundary>
  </StrictMode>,
)
