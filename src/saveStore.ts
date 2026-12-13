// Estado mínimo para el indicador "Guardado ✓". Cada escritura en la base llama a markSaved().
let lastSavedAt = 0
const listeners = new Set<() => void>()

export function markSaved() {
  lastSavedAt = Date.now()
  listeners.forEach((l) => l())
}

export function subscribeSaved(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getLastSavedAt() {
  return lastSavedAt
}
