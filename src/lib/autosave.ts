import { db } from '../db'
import { backupJson, importBackupText } from './backup'

/**
 * Respaldo automático en la carpeta respaldos/ de tu computadora (solo con el servidor de desarrollo).
 *
 * - Cada cambio en el binder (hojas, cards, adornos, portada…) espera 3 s sin más cambios y manda
 *   el binder completo a respaldos/autoguardado.json.
 * - Al abrir la app: si el binder está vacío (por ejemplo, porque el navegador borró sus datos) y hay
 *   un autoguardado, se restaura solo. Si el binder tiene algo, nunca se toca.
 */
const ENDPOINT = '/__autosave'
const WAIT_MS = 3000

let timer: ReturnType<typeof setTimeout> | null = null
let restoring = false
let saving = false
let pending = false

async function save() {
  if (saving) {
    pending = true
    return
  }
  saving = true
  try {
    const { json, pages } = await backupJson()
    // Un binder vacío nunca reemplaza al último respaldo.
    if (pages > 0 && (await db.binder.count()) > 0) {
      await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json })
    }
  } catch {
    // Sin servidor (por ejemplo, la versión publicada): no pasa nada, la app sigue igual.
  } finally {
    saving = false
    if (pending) {
      pending = false
      schedule()
    }
  }
}

function schedule() {
  if (restoring) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void save(), WAIT_MS)
}

/** Restaura el último autoguardado solo si el binder está vacío. Devuelve true si restauró. */
export async function restoreIfEmpty(): Promise<boolean> {
  if (!import.meta.env.DEV) return false
  try {
    if ((await db.binder.count()) > 0 || (await db.pages.count()) > 0) return false
    const res = await fetch(ENDPOINT, { cache: 'no-store' })
    if (!res.ok) return false
    restoring = true
    await importBackupText(await res.text())
    return true
  } catch {
    return false
  } finally {
    restoring = false
  }
}

/** Empieza a escuchar cambios del binder. */
export function startAutosave() {
  if (!import.meta.env.DEV) return
  for (const table of db.tables) {
    table.hook('creating', () => schedule())
    table.hook('updating', () => schedule())
    table.hook('deleting', () => schedule())
  }
  // Por si se cierra la pestaña justo después de un cambio.
  window.addEventListener('pagehide', () => {
    if (timer) void save()
  })
}
