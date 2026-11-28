import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import QueryProvider from './app/providers/QueryProvider'
import './index.css'
import App from './App'

// Offline app shell. Development keeps the network so code changes show up.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.error('Service worker registration failed:', error)
    })
  })
}

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Root element not found')
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryProvider>
      <App />
    </QueryProvider>
  </StrictMode>,
)