import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Analytics } from '@vercel/analytics/react'
import './index.css'
import App from './App.jsx'
import Legal from './Legal.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'
import { applyTokens } from './tokens.js'
import { applyDocumentLang } from './i18n.js'
import { legalPage } from './legalRoute.js'

// Publish the palette as CSS custom properties before the first paint, so the
// stylesheet's hover and focus rules have colours to work with.
applyTokens()
// And the language, so <html lang> is right from the first paint rather than
// only after the user touches the switch.
applyDocumentLang()

// Two standalone pages that render outside the app shell, so they work for a
// signed-out visitor (Google's OAuth review fetches the policy URL with no
// session) and don't need Supabase to answer.
const legal = legalPage(window.location.pathname)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      {legal ? <Legal page={legal} /> : <App />}
      {/* Vercel Web Analytics — page views only, and cookieless. Custom funnel
          events live in Supabase; see src/analytics.js. */}
      <Analytics />
    </ErrorBoundary>
  </StrictMode>,
)

// Production only: in dev the worker would serve cached assets over Vite's
// hot-reloaded ones, which is a confusing way to lose an afternoon.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    // A failed registration just means no offline shell — never block the app.
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
