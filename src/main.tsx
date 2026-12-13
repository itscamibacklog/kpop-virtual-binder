import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { db } from './db'
import { smoothExistingCards } from './lib/image'
import { restoreIfEmpty, startAutosave } from './lib/autosave'

async function boot() {
  // Si el navegador borró el binder, vuelve solo desde respaldos/autoguardado.json (ver lib/autosave.ts).
  await restoreIfEmpty()
  startAutosave()
  // Una sola vez: quita la trama de puntos de las photocards ya guardadas (ver lib/image.ts).
  void smoothExistingCards(db)

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
void boot()

// Instalable y sin conexión: solo en la versión publicada (en desarrollo estorbaría con la caché).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Si no se puede registrar, la app sigue funcionando igual, solo sin modo sin conexión.
    })
  })
}
