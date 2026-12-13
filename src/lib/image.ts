import type { Area } from 'react-easy-crop'

/** Proporción de una photocard (55 x 85 mm). */
export const CARD_RATIO = 55 / 85

export function isImage(file: File) {
  return file.type.startsWith('image/')
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('No se pudo leer la imagen'))
    img.src = src
  })
}

/**
 * Prepara una foto para recortarla: la reduce si es muy grande (las fotos de un celular pesan mucho y el recorte
 * tardaba o se trababa) y avisa con un mensaje claro si el navegador no puede abrir ese formato.
 */
export async function prepareForCrop(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    let img: HTMLImageElement
    try {
      img = await loadImage(url)
    } catch {
      const heic = /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)
      throw new Error(
        heic
          ? 'Este navegador no abre fotos HEIC. Pásala a JPG (en el iPhone: Ajustes › Cámara › Formatos › Más compatible) y vuelve a subirla.'
          : 'No se pudo abrir esa imagen. Prueba con otra en JPG, PNG o WebP.',
      )
    }
    const scale = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * scale))
    const h = Math.max(1, Math.round(img.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No se pudo preparar la imagen')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, w, h)
    return await toBlob(canvas)
  } finally {
    URL.revokeObjectURL(url)
  }
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('No se pudo guardar la imagen'))),
      'image/webp',
      0.88,
    )
  })
}

/**
 * Recorta la zona elegida a la proporción indicada (ancho/alto) y la comprime (WebP) para ahorrar espacio.
 * Las photocards salen de 660 x 1020; las secciones anchas de la tapa, de 1100 px de ancho.
 */
export async function cropToBlob(src: string, area: Area, aspect: number): Promise<Blob> {
  const img = await loadImage(src)
  // Las photocards salen de 440 px de ancho: es lo que se ve en pantalla (el doble en celulares con pantalla fina).
  // Más grandes, las fotos escaneadas de un photocard impreso muestran su trama de puntos (efecto muaré) al achicarse.
  const w = aspect < 1 ? CARD_WIDTH : 1100
  const h = Math.round(w / aspect)
  return toBlob(resample(img, area.x, area.y, area.width, area.height, w, h))
}

/** Ancho final de una photocard guardada. */
export const CARD_WIDTH = 440

/**
 * Achica en pasos de la mitad como máximo: un solo salto grande deja pasar la trama de puntos de las fotos
 * escaneadas (se ve como una cuadrícula encima de la imagen); varios pasos la promedian y la suavizan.
 */
export function resample(
  img: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  w: number,
  h: number,
): HTMLCanvasElement {
  let cur: CanvasImageSource = img
  let cx = sx
  let cy = sy
  let cw = sw
  let ch = sh
  while (cw / w > 2) {
    const nw = Math.max(w, Math.round(cw / 2))
    const nh = Math.max(h, Math.round(ch / 2))
    const step = document.createElement('canvas')
    step.width = nw
    step.height = nh
    const sctx = step.getContext('2d')
    if (!sctx) throw new Error('No se pudo preparar la imagen')
    sctx.imageSmoothingQuality = 'high'
    sctx.drawImage(cur, cx, cy, cw, ch, 0, 0, nw, nh)
    cur = step
    cx = 0
    cy = 0
    cw = nw
    ch = nh
  }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo preparar la imagen')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(cur, cx, cy, cw, ch, 0, 0, w, h)
  return canvas
}

/**
 * Una sola vez: las photocards que ya estaban guardadas (de 660 px) se reducen al ancho nuevo para quitar la trama
 * de puntos. Se marca en la base para no repetirlo.
 */
export async function smoothExistingCards(db: import('../db').VirtualBinderDB) {
  const KEY = 'cardsSmoothed-v1'
  if (await db.meta.get(KEY)) return
  const cards = await db.cards.toArray()
  for (const c of cards) {
    try {
      const url = URL.createObjectURL(c.blob)
      const img = await loadImage(url)
      URL.revokeObjectURL(url)
      if (img.naturalWidth <= CARD_WIDTH * 1.1) continue
      const w = CARD_WIDTH
      const h = Math.round((img.naturalHeight * w) / img.naturalWidth)
      const blob = await toBlob(resample(img, 0, 0, img.naturalWidth, img.naturalHeight, w, h))
      await db.cards.update(c.id!, { blob })
    } catch {
      // una imagen que no se pueda leer se deja como está
    }
  }
  await db.meta.put({ key: KEY, value: true })
}

/**
 * Prepara una foto o sticker propio para pegarlo: lo reduce (máx. 900 px) conservando la transparencia.
 * Las fotos de cámara (JPG) llevan marco blanco; los PNG/WebP/GIF se tratan como stickers, sin marco.
 */
export async function toStickerBlob(file: File): Promise<{ blob: Blob; aspect: number; frame: boolean }> {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * scale))
    const h = Math.max(1, Math.round(img.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No se pudo preparar la imagen')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, w, h)
    return {
      blob: await toBlob(canvas),
      aspect: h / w,
      frame: !/png|webp|gif|svg/.test(file.type),
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}
