import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'

// GitHub Pages 404s on a deep link like /stats, so routes live after a # — a
// refresh or cold start always loads.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)

// Production only — in dev this would cache Vite's served modules and fight
// hot-module-reload with stale content. See public/sw.js for what it does.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', async () => {
    // Only auto-reload for a worker that replaces an existing one — not on the
    // very first install, where there's nothing stale to refresh.
    const hadController = Boolean(navigator.serviceWorker.controller)
    let reloaded = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded) return
      reloaded = true
      window.location.reload()
    })

    const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
    // An installed phone app is usually *resumed*, not relaunched, so a new
    // version is never noticed on its own. Ask for one whenever it's foregrounded.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {})
    })
  })
}
