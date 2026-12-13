import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import VirtualConsole from './components/VirtualConsole'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
      <VirtualConsole />
    </ErrorBoundary>
  </StrictMode>,
)

// PWA: instalable y offline en web. En Electron/Capacitor no es necesario.
if (
  import.meta.env.PROD &&
  'serviceWorker' in navigator &&
  !/Capacitor/i.test(navigator.userAgent) &&
  location.protocol.startsWith('http')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}
