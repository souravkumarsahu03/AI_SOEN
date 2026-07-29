import { createRoot } from 'react-dom/client'
import hljs from 'highlight.js'
import 'highlight.js/styles/nord.css'
import './index.css'
import 'remixicon/fonts/remixicon.css'
import App from './App.jsx'

/**
 * Bundled rather than loaded from a CDN so highlighting works in production too.
 * The markdown renderer's <code> override reads `window.hljs`, so it is exposed
 * globally here.
 */
window.hljs = hljs

// StrictMode is intentionally not enabled: its double-invoked effects open two
// socket connections per project in development, which duplicates every message.
createRoot(document.getElementById('root')).render(<App />)
