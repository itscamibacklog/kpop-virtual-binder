import { db, purgeTags } from '../db'
import { downloadBlob, today } from './download'

const APP = 'virtual-binder'
const VERSION = 2

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('No se pudo leer una imagen del binder'))
    r.readAsDataURL(blob)
  })
}

async function dataUrlToBlob(url: string): Promise<Blob> {
  return (await fetch(url)).blob()
}

/** Todo el binder (hojas, cards, etiquetas, adornos y fotos) como texto JSON, y cuántas imágenes lleva. */
export async function backupJson(): Promise<{ json: string; images: number; pages: number }> {
  const [binder, pages, slots, cards, tags, decorations, photos] = await Promise.all([
    db.binder.toArray(),
    db.pages.toArray(),
    db.slots.toArray(),
    db.cards.toArray(),
    db.tags.toArray(),
    db.decorations.toArray(),
    db.photos.toArray(),
  ])
  const data = {
    app: APP,
    version: VERSION,
    exportedAt: new Date().toISOString(),
    binder,
    pages,
    slots,
    tags,
    decorations,
    cards: await Promise.all(cards.map(async (c) => ({ ...c, blob: await blobToDataUrl(c.blob) }))),
    photos: await Promise.all(photos.map(async (p) => ({ ...p, blob: await blobToDataUrl(p.blob) }))),
  }
  return { json: JSON.stringify(data), images: cards.length + photos.length, pages: pages.length }
}

/** Guarda todo el binder en un solo archivo .json que se descarga. */
export async function exportBackup(): Promise<number> {
  const { json, images } = await backupJson()
  downloadBlob(new Blob([json], { type: 'application/json' }), `virtual-binder-respaldo-${today()}.json`)
  return images
}

/** Reemplaza el binder actual por el de un respaldo. Lanza un error con un mensaje claro si el archivo no sirve. */
export async function importBackup(file: File) {
  return importBackupText(await file.text())
}

export async function importBackupText(text: string) {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Ese archivo no es un respaldo de Virtual Binder.')
  }
  if (data.app !== APP || !Array.isArray(data.binder) || !Array.isArray(data.pages)) {
    throw new Error('Ese archivo no es un respaldo de Virtual Binder.')
  }
  if (Number(data.version) > VERSION) {
    throw new Error('Este respaldo viene de una versión más nueva de Virtual Binder.')
  }
  const list = <T,>(k: string) => (Array.isArray(data[k]) ? (data[k] as T[]) : [])
  const cards = await Promise.all(
    list<{ blob: string }>('cards').map(async (c) => ({ ...c, blob: await dataUrlToBlob(c.blob) })),
  )
  const photos = await Promise.all(
    list<{ blob: string }>('photos').map(async (p) => ({ ...p, blob: await dataUrlToBlob(p.blob) })),
  )

  await db.transaction(
    'rw',
    [db.binder, db.pages, db.slots, db.cards, db.tags, db.decorations, db.photos],
    async () => {
      await Promise.all([
        db.binder.clear(),
        db.pages.clear(),
        db.slots.clear(),
        db.cards.clear(),
        db.tags.clear(),
        db.decorations.clear(),
        db.photos.clear(),
      ])
      // Se conservan los ids originales para que cada cosa siga apuntando a su hoja.
      await db.binder.bulkPut(data.binder as never[])
      await db.pages.bulkPut(data.pages as never[])
      await db.slots.bulkPut(list('slots') as never[])
      await db.cards.bulkPut(cards as never[])
      await db.tags.bulkPut(list('tags') as never[])
      await db.decorations.bulkPut(list('decorations') as never[])
      await db.photos.bulkPut(photos as never[])
    },
  )
  await purgeTags()
}

