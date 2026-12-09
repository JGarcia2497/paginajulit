import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import Toaster from './components/Toaster.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary fullScreen>
      <HashRouter>
        <App />
      </HashRouter>
      <Toaster />
    </ErrorBoundary>
  </StrictMode>,
)
