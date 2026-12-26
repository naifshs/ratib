import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import './i18n'
import './index.css'
import { registerSW } from 'virtual:pwa-register'
import { initTheme } from './lib/theme'

initTheme()

// A new version reloads the page, so it is looked for only when no entry is being typed.
registerSW({
  immediate: true,
  onRegisteredSW: (_, registration) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && !/#\/(add|edit)/.test(location.hash)) void registration?.update()
    })
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
