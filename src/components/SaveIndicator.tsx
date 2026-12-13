import { useSyncExternalStore } from 'react'
import { getLastSavedAt, subscribeSaved } from '../saveStore'

/** `compact` muestra siempre solo "Guardado ✓" (para barras angostas en el celular). */
export function SaveIndicator({ compact = false }: { compact?: boolean }) {
  const last = useSyncExternalStore(subscribeSaved, getLastSavedAt)
  return (
    <span className="text-xs whitespace-nowrap text-mute" aria-live="polite">
      {last === 0 && !compact ? 'Guardado en tu dispositivo' : 'Guardado ✓'}
    </span>
  )
}
