import type { ReactNode } from 'react'
import { DEFAULT_TITLE } from './title'
import { createRoot } from 'react-dom/client'
import { DndContext } from '@dnd-kit/core'
import { toCanvas } from 'html-to-image'
import { db, type Card, type CoverModel, type Decoration, type Page, type Photo, type Slot, type Tag } from '../db'
import { getAudioContext, playPageTurn } from './sound'
import { canEncodeMp4, encodeAudio, encodeVideo, muxMp4 } from './mp4'

/** Todo lo que hace falta para dibujar cualquier cara del binder. */
export interface TourData {
  slots: Slot[]
  cards: Map<number, Card>
  tags: Map<number, Tag>
  photos: Map<number, Photo>
  decos: Decoration[]
}

export type TourFormat = 'vertical' | 'horizontal'
export type RenderFace = (page: Page, size: { w: number; h: number }, data: TourData) => ReactNode

export interface TourResult {
  blob: Blob
  ext: 'mp4' | 'webm'
  /** Cuadros sueltos (solo con `debugTimes`). */
  debug?: string[]
}

const FACE_W = 360
const FACE_H = Math.round((FACE_W * 194) / 134)
const FLIP = 0.85 // segundos
const HOLD = 1.9
const COVER_HOLD = 1.7
const OPEN = 1.2
const CLOSE = 0.9
const TURN = 1.2
const END_HOLD = 1.9

const CANVAS: Record<TourFormat, { w: number; h: number }> = {
  vertical: { w: 720, h: 1280 },
  horizontal: { w: 1280, h: 720 },
}

async function loadAll(): Promise<{ pages: Page[]; data: TourData }> {
  const [pages, slots, cards, tags, photos, decos] = await Promise.all([
    db.pages.orderBy('order').toArray(),
    db.slots.toArray(),
    db.cards.toArray(),
    db.tags.toArray(),
    db.photos.toArray(),
    db.decorations.toArray(),
  ])
  return {
    pages,
    data: {
      slots,
      cards: new Map(cards.map((c) => [c.id!, c])),
      tags: new Map(tags.map((t) => [t.id!, t])),
      photos: new Map(photos.map((p) => [p.id!, p])),
      decos,
    },
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Espera a que todas las imágenes de un contenedor estén listas. */
async function imagesReady(root: HTMLElement, timeout = 6000) {
  const t0 = performance.now()
  for (;;) {
    const imgs = [...root.querySelectorAll('img')]
    if (imgs.every((i) => i.complete && i.naturalWidth > 0)) return
    if (performance.now() - t0 > timeout) return
    await sleep(80)
  }
}

/** Dibuja nodos de React fuera de la pantalla y los fotografía a canvas. */
async function rasterize(nodes: ReactNode[], width: number, scale: number): Promise<HTMLCanvasElement[]> {
  const host = document.createElement('div')
  host.className = 'no-anim'
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;pointer-events:none;`
  document.body.appendChild(host)
  const root = createRoot(host)
  root.render(
    <DndContext>
      {nodes.map((n, i) => (
        <div key={i} data-shot={i} style={{ display: 'inline-block', padding: 24 }}>
          {n}
        </div>
      ))}
    </DndContext>,
  )
  try {
    await sleep(250)
    await imagesReady(host)
    await sleep(120)
    const out: HTMLCanvasElement[] = []
    for (let i = 0; i < nodes.length; i++) {
      const el = host.querySelector<HTMLElement>(`[data-shot="${i}"]`)!
      out.push(await toCanvas(el, { pixelRatio: scale, cacheBust: false }))
    }
    return out
  } finally {
    root.unmount()
    host.remove()
  }
}

/** Recorta los bordes transparentes de una captura. Devuelve null si está vacía o salió negra (captura fallida). */
function trimmed(c: HTMLCanvasElement): HTMLCanvasElement | null {
  const ctx = c.getContext('2d')
  if (!ctx || c.width < 10 || c.height < 10) return null
  const { width, height } = c
  const data = ctx.getImageData(0, 0, width, height).data
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let lum = 0
  let opaque = 0
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4
      if (data[i + 3] > 24) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        lum += data[i] + data[i + 1] + data[i + 2]
        opaque++
      }
    }
  }
  if (maxX < 0 || opaque < 200) return null
  if (lum / opaque / 3 < 28) return null // casi todo negro: la captura salió mal
  const out = document.createElement('canvas')
  out.width = maxX - minX + 2
  out.height = maxY - minY + 2
  out.getContext('2d')!.drawImage(c, minX, minY, out.width, out.height, 0, 0, out.width, out.height)
  return out
}

/**
 * Pone papel claro detrás de la cara: las hojas con fondo transparente dejaban ver el rosa del video
 * a medias, y al girar se notaba un parpadeo entre blanco y rosa.
 */
function solidPage(c: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = c.width
  out.height = c.height
  const g = out.getContext('2d')!
  g.fillStyle = '#fbf7f9'
  g.beginPath()
  g.roundRect(0, 0, c.width, c.height, 24)
  g.fill()
  g.drawImage(c, 0, 0)
  return out
}

/** Portada de respaldo, pintada a mano, por si la captura de la real falla: el video siempre empieza en una portada. */
function paintCover(w: number, h: number, color: string, title: string, back: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const r = w * 0.06
  const body = () => {
    g.beginPath()
    g.roundRect(0, 0, w, h, r)
  }
  body()
  g.fillStyle = color
  g.fill()
  body()
  const sheen = g.createLinearGradient(0, 0, w, h)
  sheen.addColorStop(0, 'rgba(255,255,255,.4)')
  sheen.addColorStop(0.5, 'rgba(255,255,255,.05)')
  sheen.addColorStop(1, 'rgba(0,0,0,.12)')
  g.fillStyle = sheen
  g.fill()
  // lomo
  const spineX = back ? w * 0.93 : 0
  g.fillStyle = 'rgba(0,0,0,.12)'
  g.fillRect(spineX, 0, w * 0.07, h)
  // costura
  g.strokeStyle = 'rgba(255,255,255,.85)'
  g.setLineDash([6, 5])
  g.lineWidth = 2
  g.beginPath()
  g.roundRect(w * 0.06, h * 0.03, w * 0.88, h * 0.94, r * 0.7)
  g.stroke()
  if (!back) {
    g.setLineDash([])
    g.fillStyle = 'rgba(255,255,255,.75)'
    g.beginPath()
    g.roundRect(w * 0.14, h * 0.4, w * 0.72, h * 0.2, 14)
    g.fill()
    g.fillStyle = '#3b3b3f'
    g.textAlign = 'center'
    g.font = `700 ${Math.round(w * 0.085)}px system-ui, sans-serif`
    g.fillText(title || DEFAULT_TITLE, w / 2, h * 0.52, w * 0.66)
  }
  return c
}

/**
 * Fotografía la portada 3D real (osito, perrito o clásico) dibujándola fuera de la pantalla, quieta.
 * Devuelve null si no hay WebGL o tarda demasiado (entonces se usa la portada de respaldo).
 */
async function snapshotCover3D(model: CoverModel, color: string, back: boolean): Promise<HTMLCanvasElement | null> {
  const { default: Cover3D } = await import('../components/Cover3D')
  const w = 560
  const h = Math.round(w / (model === 'clasico' ? 5 / 7 : 6 / 7))
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${w}px;height:${h}px;pointer-events:none;`
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    const shot = await new Promise<HTMLCanvasElement | null>((resolve) => {
      const timer = window.setTimeout(() => resolve(null), 9000)
      root.render(
        <div style={{ position: 'relative', width: w, height: h }}>
          <Cover3D
            model={model}
            color={color}
            still
            back={back}
            onFail={() => {
              window.clearTimeout(timer)
              resolve(null)
            }}
            onReady={(c) => {
              window.clearTimeout(timer)
              const out = document.createElement('canvas')
              out.width = c.width
              out.height = c.height
              out.getContext('2d')!.drawImage(c, 0, 0)
              resolve(out)
            }}
          />
        </div>,
      )
    })
    return shot
  } finally {
    root.unmount()
    host.remove()
  }
}

/** Número pseudoaleatorio estable (los brillitos de cada hoja quedan siempre en el mismo lugar). */
function seeded(seed: number) {
  let t = (seed * 2654435761) >>> 0 || 1
  return () => {
    t ^= t << 13
    t ^= t >>> 17
    t ^= t << 5
    return ((t >>> 0) % 10000) / 10000
  }
}

function pickMime(withAudio: boolean): { mime: string; ext: 'mp4' | 'webm' } {
  const options: [string, 'mp4' | 'webm'][] = [
    [withAudio ? 'video/mp4;codecs=avc1.42E01E,mp4a.40.2' : 'video/mp4;codecs=avc1.42E01E', 'mp4'],
    ['video/mp4', 'mp4'],
    [withAudio ? 'video/webm;codecs=vp9,opus' : 'video/webm;codecs=vp9', 'webm'],
    [withAudio ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8', 'webm'],
    ['video/webm', 'webm'],
  ]
  for (const [mime, ext] of options) if (MediaRecorder.isTypeSupported(mime)) return { mime, ext }
  throw new Error('Este navegador no puede grabar video. Prueba con Chrome, Edge o Safari actualizado.')
}

interface Options {
  title: string
  /** Color del binder, para pintar la portada de respaldo si la captura falla. */
  coverColor: string
  /** Modelo de portada: el video usa la misma portada 3D que ves en la app. */
  coverModel?: CoverModel
  format: TourFormat
  withSound: boolean
  renderFace: RenderFace
  /** La portada del binder: de frente o, con `true`, la parte de atrás. */
  renderCover: (back: boolean) => ReactNode
  onProgress: (label: string, pct: number) => void
  /** Solo para pruebas: devuelve cuadros sueltos en esos segundos en vez de grabar. */
  debugTimes?: number[]
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2)

/**
 * Graba el recorrido del binder, siempre en este orden:
 * portada cerrada → se abre → cada par de hojas con giro 3D → se cierra → gira y muestra la parte de atrás.
 */
export async function recordTour(opts: Options): Promise<TourResult> {
  const { title, coverColor, coverModel = 'clasico', format, withSound, renderFace, renderCover, onProgress } = opts
  // Siempre se ven las dos caras abiertas, como un libro, también en vertical.
  const vertical = format === 'vertical'
  const single = false
  const { w: W, h: H } = CANVAS[format]

  onProgress('Preparando las hojas…', 3)
  const { pages, data } = await loadAll()
  if (pages.length === 0) throw new Error('Tu binder todavía no tiene hojas.')

  // 1) Fotografiar cada cara (una por una, para no saturar la memoria) y la portada por delante y por detrás.
  const faces: HTMLCanvasElement[] = []
  for (let i = 0; i < pages.length; i++) {
    onProgress(`Fotografiando la cara ${i + 1} de ${pages.length}…`, 5 + (i / pages.length) * 40)
    const [canvas] = await rasterize(
      [renderFace(pages[i], { w: FACE_W, h: FACE_H }, data)],
      FACE_W + 48,
      2,
    )
    faces.push(solidPage(trimmed(canvas) ?? canvas))
  }
  onProgress('Fotografiando la portada…', 48)
  let shots: (HTMLCanvasElement | null)[] = []
  try {
    const front3d = await snapshotCover3D(coverModel, coverColor, false)
    const back3d = front3d ? await snapshotCover3D(coverModel, coverColor, true) : null
    shots = [front3d, back3d]
  } catch {
    shots = []
  }
  if (!shots[0] || !shots[1]) {
    try {
      const css = await rasterize([renderCover(true), renderCover(true)], 460, 2)
      shots = [shots[0] ?? css[0], shots[1] ?? css[1]]
    } catch {
      /* se usa la de respaldo */
    }
  }
  // Si alguna captura falla, se pinta una portada de respaldo: el video siempre empieza en la portada.
  const coverFront = (shots[0] && trimmed(shots[0])) || paintCover(520, 730, coverColor, title, false)
  const coverBack = (shots[1] && trimmed(shots[1])) || paintCover(520, 730, coverColor, title, true)

  // 2) Armar la animación en un canvas y grabarla.
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  // 0 = los cuadros se piden a mano (requestFrame) después de dibujar cada uno; así no dependen de que la
  // pestaña esté a la vista.
  const stream = canvas.captureStream(0)
  const videoTrack = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void }

  let dest: MediaStreamAudioDestinationNode | null = null
  if (withSound) {
    const ac = getAudioContext()
    if (ac.state === 'suspended') await ac.resume()
    dest = ac.createMediaStreamDestination()
    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t))
  }
  const { mime, ext } = pickMime(!!dest)
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10_000_000 })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const stopped = new Promise<void>((r) => (recorder.onstop = () => r()))

  // Medidas en el cuadro. Vertical: una hoja grande a la vez. Horizontal: las dos hojas abiertas.
  const margin = vertical ? 20 : 40
  const pw = single
    ? Math.min(W - 110, ((H - 430) * 134) / 194)
    : Math.min((W - margin * 2) / 2, ((H - 170) * 134) / 194)
  const ph = (pw * 194) / 134
  const cx = W / 2
  const cy = single ? H / 2 + 10 : H / 2 + 4
  const faceX = single ? cx - pw / 2 : cx - pw // borde izquierdo de lo que se ve
  const spreadCount = single ? faces.length : Math.ceil(faces.length / 2)
  const face = (i: number) => faces[i] ?? null

  // Binder cerrado: un poco más alto que las hojas, con su proporción real
  const coverH = single ? ph * 0.92 : ph + 36 // igual de alto que las tapas del binder abierto
  const coverW = Math.min(W - 60, (coverFront.width / coverFront.height) * coverH)

  const background = () => {
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, '#fdf3f7')
    g.addColorStop(1, '#f6dde8')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }

  /** Nombre del binder en una nubecita blanca con costura rosa, como en la app. */
  const heading = (alpha = 1, topOf = cy - ph / 2) => {
    if (alpha <= 0) return
    const fs = vertical ? 40 : 30
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.font = `800 ${fs}px ui-rounded, "Nunito", system-ui, sans-serif`
    const text = title || DEFAULT_TITLE
    const tw = Math.min(ctx.measureText(text).width, W - 160)
    const bw = tw + fs * 1.6
    const bh = fs * 1.75
    const bx = cx - bw / 2
    const by = topOf - bh - (vertical ? 95 : 22)
    ctx.shadowColor = 'rgba(138,61,95,.2)'
    ctx.shadowBlur = 14
    ctx.shadowOffsetY = 4
    ctx.fillStyle = '#fffafc'
    ctx.beginPath()
    ctx.roundRect(bx, by, bw, bh, bh / 2)
    ctx.fill()
    // Borde de nube: bolitas alrededor
    const n = Math.round((bw * 2 + bh * 2) / 15)
    for (let i = 0; i < n; i++) {
      const u = i / n
      const per = 2 * (bw - bh) + Math.PI * bh
      let d = u * per
      let x: number
      let y: number
      if (d < bw - bh) {
        x = bx + bh / 2 + d
        y = by
      } else if ((d -= bw - bh) < (Math.PI * bh) / 2) {
        const a = -Math.PI / 2 + d / (bh / 2)
        x = bx + bw - bh / 2 + Math.cos(a) * (bh / 2)
        y = by + bh / 2 + Math.sin(a) * (bh / 2)
      } else if ((d -= (Math.PI * bh) / 2) < bw - bh) {
        x = bx + bw - bh / 2 - d
        y = by + bh
      } else {
        d -= bw - bh
        const a = Math.PI / 2 + d / (bh / 2)
        x = bx + bh / 2 + Math.cos(a) * (bh / 2)
        y = by + bh / 2 + Math.sin(a) * (bh / 2)
      }
      ctx.beginPath()
      ctx.arc(x, y, 6.5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.shadowColor = 'transparent'
    ctx.setLineDash([7, 5])
    ctx.strokeStyle = '#eba3c0'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(bx + 7, by + 7, bw - 14, bh - 14, (bh - 14) / 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = '#8a3d5f'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, cx, by + bh / 2 + 1, W - 160)
    ctx.restore()
  }

  /** Marca de agua fija: solo letra (sin fondo), discreta pero clara sobre el rosa. */
  const watermark = () => {
    const fs1 = vertical ? 25 : 18
    const fs2 = vertical ? 19 : 14
    const y = vertical ? H - 190 : H - 44
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = 'rgba(255,255,255,.9)'
    ctx.shadowBlur = 6
    ctx.fillStyle = '#7a2f52'
    ctx.font = `800 ${fs1}px ui-rounded, "Nunito", system-ui, sans-serif`
    ctx.fillText('✦ Hecho en Virtual Binder ✦', cx, y - fs2 / 2 - 3)
    ctx.fillStyle = '#9a4f72'
    ctx.font = `600 ${fs2}px ui-rounded, "Nunito", system-ui, sans-serif`
    ctx.fillText('la app de binders de @cami.backlog', cx, y + fs1 / 2 + 1)
    ctx.restore()
  }
  /** Destellos finos que titilan encima de una hoja o de la portada (posiciones fijas por semilla). */
  const sparkles = (seed: number, x: number, y: number, w: number, h: number, t: number, count = 11) => {
    const r = seeded(seed + 3)
    ctx.save()
    ctx.fillStyle = '#ffffff'
    ctx.shadowColor = 'rgba(255,170,205,.95)'
    for (let i = 0; i < count; i++) {
      const px = x + (0.05 + r() * 0.9) * w
      const py = y + (0.04 + r() * 0.92) * h
      const size = w * (0.03 + r() * 0.05)
      const period = 1.8 + r() * 1.8
      const phase = r()
      const rot = (r() - 0.5) * 0.5
      const k = Math.max(0, Math.sin(2 * Math.PI * (t / period + phase)))
      const a = k * k * k
      if (a < 0.02) continue
      ctx.globalAlpha = a
      ctx.shadowBlur = 10 * a
      ctx.save()
      ctx.translate(px, py)
      ctx.rotate(rot + a * 0.35)
      const s = size * (0.4 + 0.6 * a)
      const vx = s * 0.34 // rayo horizontal más corto
      ctx.beginPath()
      ctx.moveTo(0, -s / 2)
      ctx.quadraticCurveTo(s * 0.03, -s * 0.03, vx, 0)
      ctx.quadraticCurveTo(s * 0.03, s * 0.03, 0, s / 2)
      ctx.quadraticCurveTo(-s * 0.03, s * 0.03, -vx, 0)
      ctx.quadraticCurveTo(-s * 0.03, -s * 0.03, 0, -s / 2)
      ctx.fill()
      ctx.restore()
    }
    ctx.restore()
  }

  const paper = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = '#f6f1ee'
    ctx.fillRect(x, y, w, h)
  }
  const drawFace = (img: HTMLCanvasElement | null, x: number, y = cy - ph / 2) => {
    ctx.save()
    ctx.shadowColor = 'rgba(80,40,60,.28)'
    ctx.shadowBlur = 22
    ctx.shadowOffsetY = 8
    if (img) ctx.drawImage(img, x, y, pw, ph)
    else paper(x, y, pw, ph)
    ctx.restore()
  }
  /**
   * Una hoja del binder abierto curvada hacia el lomo, como las páginas de un libro: cerca del lomo se
   * "hunde" (se ve un poco más baja y con sombra) y hacia afuera se levanta. side: -1 = izquierda, 1 = derecha.
   */
  const drawPageCurved = (img: HTMLCanvasElement | null, side: -1 | 1, x0?: number) => {
    const x = x0 ?? (side === 1 ? cx : cx - pw)
    const sp = side === 1 ? x : x + pw // posición del lomo
    const y = cy - ph / 2
    if (!img) return paper(x, y, pw, ph)
    const N = 32
    const dip = 0.05
    for (let j = 0; j < N; j++) {
      const u0 = j / N
      const u1 = (j + 1) / N
      const m = (u0 + u1) / 2
      const d = side === 1 ? m : 1 - m // 0 en el lomo, 1 en el borde de afuera
      const hh = ph * (1 - dip * (1 - d) * (1 - d))
      ctx.drawImage(img, u0 * img.width, 0, (u1 - u0) * img.width, img.height, x + u0 * pw, cy - hh / 2, pw / N + 0.6, hh)
    }
    // sombra suave en la zona del lomo y un velo de luz en el borde de afuera
    const sw = pw * 0.34
    const gx = side === 1 ? sp : sp - sw
    const g = ctx.createLinearGradient(sp, 0, side === 1 ? sp + sw : sp - sw, 0)
    g.addColorStop(0, 'rgba(60,25,45,.32)')
    g.addColorStop(1, 'rgba(60,25,45,0)')
    ctx.fillStyle = g
    ctx.fillRect(gx, cy - (ph * (1 - dip)) / 2, sw, ph * (1 - dip))
  }
  const drawSpread = (left: HTMLCanvasElement | null, right: HTMLCanvasElement | null) => {
    drawPageCurved(left, -1)
    drawPageCurved(right, 1)
  }

  /** Las tapas del binder abierto: un marco del color de la portada, un poco más grande que las hojas. */
  const backing = (alpha = 1) => {
    if (alpha <= 0) return
    const pad = 18
    const x = cx - pw - pad
    const y = cy - ph / 2 - pad
    const w = pw * 2 + pad * 2
    const h = ph + pad * 2
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.shadowColor = 'rgba(80,40,60,.32)'
    ctx.shadowBlur = 26
    ctx.shadowOffsetY = 10
    ctx.fillStyle = coverColor
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, 22)
    ctx.fill()
    ctx.shadowColor = 'transparent'
    // lomo: una línea suave en el centro y un velo oscuro sutil en los bordes
    ctx.fillStyle = 'rgba(0,0,0,.10)'
    ctx.fillRect(cx - 1.5, y + 6, 3, h - 12)
    ctx.restore()
  }
  /** Binder cerrado (por delante o por detrás), centrado, con sombra. */
  const drawClosed = (img: HTMLCanvasElement, scale = 1, alpha = 1) => {
    if (alpha <= 0) return
    const h = coverH * scale
    const w = (img.width / img.height) * h
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.shadowColor = 'rgba(80,40,60,.3)'
    ctx.shadowBlur = 26
    ctx.shadowOffsetY = 10
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h)
    ctx.restore()
  }

  /**
   * Una hoja girando sobre el eje vertical en `sx`, dibujada en tiras para dar perspectiva (el borde libre
   * se acerca). theta = 0: sobre la derecha, mostrando `front`; theta = π: sobre la izquierda, mostrando `back`.
   */
  const STRIPS = 48
  const drawLeaf = (
    sx: number,
    front: HTMLCanvasElement | null,
    back: HTMLCanvasElement | null,
    theta: number,
    frontW: number,
    frontH: number,
    curveFront = true,
  ) => {
    const c = Math.cos(theta)
    const s = Math.sin(theta)
    const showFront = c >= 0
    const img = showFront ? front : back
    const full = showFront ? frontW : pw
    const baseH = showFront ? frontH : ph
    const wDest = full * Math.abs(c)
    if (wDest < 1) return
    const cw = img ? img.width : 1
    const chh = img ? img.height : 1
    for (let j = 0; j < STRIPS; j++) {
      const u0 = j / STRIPS
      const u1 = (j + 1) / STRIPS
      // distancia al lomo: en la cara de adelante empieza en el borde izquierdo; en la de atrás, en el derecho
      const d = showFront ? (u0 + u1) / 2 : 1 - (u0 + u1) / 2
      // La hoja conserva la curva hacia el lomo de las hojas quietas y la va soltando al levantarse
      // (así no "se acomoda" de golpe al terminar el giro).
      const curve = showFront && !curveFront ? 0 : 0.05 * c * c * (1 - d) * (1 - d)
      const hh = baseH * (1 + 0.09 * s * d) * (1 - curve)
      const x = showFront ? sx + wDest * u0 : sx - wDest * (1 - u0)
      if (img) ctx.drawImage(img, u0 * cw, 0, (u1 - u0) * cw, chh, x, cy - hh / 2, wDest / STRIPS + 0.6, hh)
      else paper(x, cy - hh / 2, wDest / STRIPS + 0.6, hh)
    }
    // sombra del lomo (la misma de las hojas quietas, que se va con el giro)
    if (curveFront || !showFront) {
      const sw = wDest * 0.34
      const gs = ctx.createLinearGradient(sx, 0, showFront ? sx + sw : sx - sw, 0)
      gs.addColorStop(0, `rgba(60,25,45,${0.32 * c * c})`)
      gs.addColorStop(1, 'rgba(60,25,45,0)')
      ctx.fillStyle = gs
      ctx.fillRect(showFront ? sx : sx - sw, cy - (baseH * 0.95) / 2, sw, baseH * 0.95)
    }
    // sombra que cruza la hoja
    ctx.save()
    ctx.globalAlpha = 0.28 * s
    const gx0 = showFront ? sx : sx - wDest
    const g = ctx.createLinearGradient(gx0, 0, gx0 + wDest, 0)
    g.addColorStop(showFront ? 0 : 1, 'rgba(0,0,0,.9)')
    g.addColorStop(showFront ? 1 : 0, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(gx0, cy - baseH / 2, wDest, baseH)
    ctx.restore()
  }

  /** El binder cerrado girando sobre su eje central (para mostrar la parte de atrás). */
  const drawTurn = (theta: number) => {
    const c = Math.cos(theta)
    const s = Math.sin(theta)
    const showFront = c >= 0
    const img = showFront ? coverFront : coverBack
    const full = (img.width / img.height) * coverH
    const wDest = full * Math.abs(c)
    if (wDest < 1) return
    ctx.save()
    ctx.shadowColor = 'rgba(80,40,60,.3)'
    ctx.shadowBlur = 26
    ctx.shadowOffsetY = 10
    for (let j = 0; j < STRIPS; j++) {
      const u0 = j / STRIPS
      const u1 = (j + 1) / STRIPS
      const side = (u0 + u1) / 2 - 0.5 // -0.5 .. 0.5
      // el lado que se acerca crece; el que se aleja, se achica
      const hh = coverH * (1 + 0.1 * s * (showFront ? side : -side) * 2)
      const x = cx - wDest / 2 + wDest * u0
      ctx.drawImage(img, u0 * img.width, 0, (u1 - u0) * img.width, img.height, x, cy - hh / 2, wDest / STRIPS + 0.6, hh)
    }
    ctx.restore()
  }

  // Línea de tiempo: portada → abrir → hojas → cerrar → girar → parte de atrás
  type Seg =
    | { kind: 'cover'; dur: number }
    | { kind: 'open'; dur: number }
    | { kind: 'hold'; dur: number; s: number }
    | { kind: 'flip'; dur: number; from: number }
    | { kind: 'close'; dur: number }
    | { kind: 'turn'; dur: number }
    | { kind: 'end'; dur: number }
  const timeline: Seg[] = [{ kind: 'cover', dur: COVER_HOLD }, { kind: 'open', dur: OPEN }]
  for (let s = 0; s < spreadCount; s++) {
    timeline.push({ kind: 'hold', dur: single ? HOLD * 0.8 : HOLD, s })
    if (s < spreadCount - 1) timeline.push({ kind: 'flip', dur: FLIP, from: s })
  }
  // Al cerrar, el video termina con la portada de frente (nunca se muestra la parte de atrás).
  timeline.push({ kind: 'close', dur: CLOSE }, { kind: 'end', dur: END_HOLD })
  const total = timeline.reduce((a, s) => a + s.dur, 0)

  const coverTop = () => cy - coverH / 2
  const faceSparkles = (i: number, x: number, time: number) => sparkles(i * 17 + 1, x, cy - ph / 2, pw, ph, time)
  const coverSparkles = (time: number, scale = 1) => {
    const h = coverH * scale
    const w = (coverFront.width / coverFront.height) * h
    sparkles(999, cx - w / 2, cy - h / 2, w, h, time, 7)
  }

  const frame = (seg: Seg, t: number, time: number) => {
    const p = clamp01(t / seg.dur)
    background()
    switch (seg.kind) {
      case 'cover':
        // El video empieza siempre con el binder cerrado, de frente.
        heading(1, coverTop())
        drawClosed(coverFront, 1 + 0.04 * p)
        coverSparkles(time, 1 + 0.04 * p)
        break
      case 'open': {
        // La portada gira sobre el lomo y deja ver la primera cara.
        const e = ease(p)
        if (single) {
          const sx = cx - coverW / 2
          heading(1, coverTop() + (cy - ph / 2 - coverTop()) * e)
          drawFace(face(0), faceX)
          drawLeaf(sx, coverFront, null, Math.PI * e * 0.5, coverW, coverH)
        } else {
          const sx = cx - coverW / 2 + (coverW / 2) * e
          heading(1, coverTop() + (cy - ph / 2 - coverTop()) * e)
          backing(e)
          drawPageCurved(face(1), 1, sx)
          drawLeaf(sx, coverFront, face(0), Math.PI * e, coverW, coverH, false)
        }
        break
      }
      case 'hold':
        heading()
        backing()
        if (single) {
          drawFace(face(seg.s), faceX)
          faceSparkles(seg.s, faceX, time)
        } else {
          drawSpread(face(seg.s * 2), face(seg.s * 2 + 1))
          faceSparkles(seg.s * 2, cx - pw, time)
          faceSparkles(seg.s * 2 + 1, cx, time)
        }
        break
      case 'flip': {
        heading()
        const theta = Math.PI * ease(p)
        backing()
        if (single) {
          // La hoja actual se levanta desde el lomo (izquierda) y deja ver la siguiente
          drawFace(face(seg.from + 1), faceX)
          drawLeaf(faceX, face(seg.from), null, theta * 0.5, pw, ph)
        } else {
          // izquierda vieja y derecha nueva (debajo de la hoja que gira)
          drawSpread(face(seg.from * 2), face((seg.from + 1) * 2 + 1))
          drawLeaf(cx, face(seg.from * 2 + 1), face((seg.from + 1) * 2), theta, pw, ph)
        }
        break
      }
      case 'close': {
        // Se cierra el binder: las hojas se desvanecen y vuelve la portada.
        const e = ease(p)
        heading(1, cy - ph / 2 + (coverTop() - (cy - ph / 2)) * e)
        backing(1 - e)
        ctx.save()
        ctx.globalAlpha = 1 - e
        if (single) drawFace(face(faces.length - 1), faceX)
        else {
          const last = spreadCount - 1
          drawSpread(face(last * 2), face(last * 2 + 1))
        }
        ctx.restore()
        drawClosed(coverFront, 1.1 - 0.1 * e, e)
        break
      }
      case 'turn':
        heading(1, coverTop())
        drawTurn(Math.PI * ease(p))
        break
      case 'end':
        heading(1, coverTop())
        drawClosed(coverFront, 1 + 0.03 * p)
        coverSparkles(time, 1 + 0.03 * p)
        break
    }
    watermark()
  }
  const starts: number[] = []
  timeline.reduce((acc, seg) => (starts.push(acc), acc + seg.dur), 0)

  // Solo para depurar: dibuja cuadros sueltos del video en los segundos indicados, sin grabar.
  if (opts.debugTimes) {
    const debug = opts.debugTimes.map((t) => {
      let i = 0
      while (i + 1 < starts.length && starts[i + 1] <= t) i++
      frame(timeline[i], Math.min(timeline[i].dur, t - starts[i]), t)
      return canvas.toDataURL('image/jpeg', 0.8)
    })
    return { blob: new Blob(), ext: 'mp4', debug }
  }

  // Camino principal: armar el MP4 cuadro por cuadro con WebCodecs (color estándar, 30 cuadros fijos).
  if (canEncodeMp4()) {
    stream.getTracks().forEach((t) => t.stop())
    const FPS = 30
    const frames = Math.ceil(total * FPS)
    const video = await encodeVideo(
      canvas,
      frames,
      FPS,
      (i) => {
        const t = i / FPS
        let k = 0
        while (k + 1 < starts.length && starts[k + 1] <= t) k++
        frame(timeline[k], Math.min(timeline[k].dur, t - starts[k]), t)
      },
      (i) => i % 15 === 0 && onProgress('Armando el video…', 50 + (i / frames) * 44),
    )
    let audio: Awaited<ReturnType<typeof encodeAudio>> = null
    if (withSound) {
      onProgress('Agregando el sonido de las hojas…', 95)
      try {
        const rate = 48000
        const off = new OfflineAudioContext(2, Math.ceil(total * rate), rate)
        timeline.forEach((seg, k) => {
          const dur = seg.kind === 'flip' ? FLIP : seg.kind === 'open' ? OPEN : seg.kind === 'turn' ? TURN : 0
          if (dur) playPageTurn(dur, { context: off, at: starts[k], force: true, out: off.destination })
        })
        audio = await encodeAudio(await off.startRendering())
      } catch {
        audio = null
      }
    }
    onProgress('Listo', 100)
    return { blob: muxMp4(video, { width: W, height: H, fps: FPS }, audio ?? undefined), ext: 'mp4' }
  }

  // Respaldo para navegadores sin WebCodecs: grabación en tiempo real.
  // Reloj de 30 cuadros por segundo en un Worker: no se frena aunque la pestaña quede en segundo plano
  // (requestAnimationFrame sí se frena y el video saldría a saltos).
  const workerUrl = URL.createObjectURL(
    new Blob(['let id;onmessage=(e)=>{if(e.data==="start"){id=setInterval(()=>postMessage(1),33)}else{clearInterval(id)}}'], {
      type: 'text/javascript',
    }),
  )
  const ticker = new Worker(workerUrl)

  // Primer cuadro (la portada) antes de empezar a grabar, para que el video nunca arranque en otra cosa.
  frame(timeline[0], 0, 0)
  videoTrack.requestFrame?.()
  recorder.start(250)
  const startedAt = performance.now()
  let soundedFlip = -1
  await new Promise<void>((resolve) => {
    ticker.onmessage = () => {
      const t = (performance.now() - startedAt) / 1000
      if (t >= total) return resolve()
      let i = 0
      while (i + 1 < starts.length && starts[i + 1] <= t) i++
      const seg = timeline[i]
      if (seg.kind === 'flip' && dest && soundedFlip !== seg.from) {
        soundedFlip = seg.from
        playPageTurn(FLIP, { out: dest, force: true })
      }
      // Al abrir y al girar también suena la hoja
      if ((seg.kind === 'open' || seg.kind === 'turn') && dest && soundedFlip !== -10 - i) {
        soundedFlip = -10 - i
        playPageTurn(seg.kind === 'open' ? OPEN : TURN, { out: dest, force: true })
      }
      frame(seg, Math.min(seg.dur, t - starts[i]), t)
      videoTrack.requestFrame?.()
      onProgress('Grabando el recorrido…', 50 + (t / total) * 48)
    }
    ticker.postMessage('start')
  })
  ticker.postMessage('stop')
  ticker.terminate()
  URL.revokeObjectURL(workerUrl)
  recorder.stop()
  await stopped
  stream.getTracks().forEach((t) => t.stop())
  onProgress('Listo', 100)
  return { blob: new Blob(chunks, { type: mime.split(';')[0] }), ext }
}
