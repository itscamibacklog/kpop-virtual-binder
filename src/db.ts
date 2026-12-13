import Dexie, { type Table } from 'dexie'
import { markSaved } from './saveStore'

export type CoverPattern = 'liso' | 'puntos' | 'corazones' | 'estrellas'
export type CoverMaterial = 'cuero' | 'peluche'
/** Modelo de portada: el clásico (etiqueta con título) o un animalito de peluche con carita. */
export type CoverModel = 'clasico' | 'osito' | 'perrito'

/** Un solo binder por persona: siempre id 'main'. */
export interface Binder {
  id: 'main'
  title: string
  coverColor: string
  /** Ya no se puede elegir; queda solo en binders antiguos y se ignora. */
  coverPattern?: CoverPattern
  /** Binders creados antes de existir el peluche no lo tienen: se tratan como 'cuero'. */
  coverMaterial?: CoverMaterial
  /** Binders anteriores no lo tienen: se tratan como 'clasico'. */
  coverModel?: CoverModel
  createdAt: number
  updatedAt: number
}

export const TRANSPARENT = 'transparent'
/** Bolsillos por cara (2x2). */
export const SLOTS_PER_PAGE = 4

export interface Page {
  id?: number
  /**
   * 'cover' = tapa interior (siempre la primera cara, a la izquierda): bolsillos de cuero apilados abajo y
   * fotos de distintos tamaños arriba. Sin `kind` es una hoja normal de photocards.
   */
  kind?: 'cover'
  order: number
  /** Color de fondo de la hoja; 'transparent' por defecto. */
  background: string
  /** Color de los bolsillos; 'transparent' por defecto. */
  pocketBackground?: string
}

export interface Slot {
  id?: number
  pageId: number
  /** 0-3 (2x2) */
  position: number
  cardId: number | null
}

export interface Card {
  id?: number
  blob: Blob
  tagIds: number[]
  createdAt: number
}

export interface Tag {
  id?: number
  name: string
  color: string
}

/** Adorno PNG puesto sobre una hoja. x, y = centro en % de la hoja; scale = ancho en % de la hoja. */
export interface Decoration {
  id?: number
  pageId: number
  /** "estilo/archivo", ej. "pink-aesthetic/lazo_01". Vacío si es una foto propia (photoId). */
  itemId: string
  /** Foto o sticker propio subido por la usuaria. */
  photoId?: number
  /** Alto/ancho de la foto propia. */
  aspect?: number
  /** Foto con marco blanco (fotos de cámara); los PNG con transparencia van sin marco. */
  frame?: boolean
  x: number
  y: number
  scale: number
  rotation: number
  z: number
}

/** Imagen propia pegada como adorno (no cuenta como photocard). */
export interface Photo {
  id?: number
  blob: Blob
  createdAt: number
}

export interface Meta {
  key: string
  value: unknown
}

export interface Spot {
  pageId: number
  position: number
}

export class VirtualBinderDB extends Dexie {
  binder!: Table<Binder, 'main'>
  pages!: Table<Page, number>
  slots!: Table<Slot, number>
  cards!: Table<Card, number>
  tags!: Table<Tag, number>
  decorations!: Table<Decoration, number>
  photos!: Table<Photo, number>
  meta!: Table<Meta, string>

  constructor() {
    super('virtual-binder')
    this.version(1).stores({
      binder: 'id',
      pages: '++id, order',
      slots: '++id, pageId, [pageId+position]',
      cards: '++id',
      tags: '++id, name',
      decorations: '++id, pageId',
      meta: 'key',
    })
    // v2: fotos y stickers propios pegados sobre las hojas.
    this.version(2).stores({ photos: '++id' })
  }
}

export const db = new VirtualBinderDB()

// ---------------------------------------------------------------- portada

export interface CoverValues {
  title: string
  coverColor: string
  coverMaterial: CoverMaterial
  coverModel: CoverModel
}

export async function createBinder(values: CoverValues) {
  const now = Date.now()
  await db.transaction('rw', [db.binder, db.pages, db.slots, db.cards, db.decorations], async () => {
    await db.binder.put({ id: 'main', ...values, createdAt: now, updatedAt: now })
    // Todo binder nace con la tapa interior y una primera hoja (fondo transparente).
    await insertCoverPages()
    if ((await db.pages.filter((p) => !p.kind).count()) === 0) {
      await db.pages.add({ order: 0, background: TRANSPARENT, pocketBackground: TRANSPARENT })
    }
  })
  markSaved()
}

/** Primera posición de las fotitos de la tapa (las anteriores son los bolsillos). Ver lib/sections.ts. */
const COVER_PHOTO_START = 4
const COVER_PHOTO_COUNT = 9

/**
 * Crea (o acomoda) la tapa interior: siempre va antes de las hojas. Si el binder tenía la "tapa derecha"
 * de una versión anterior, su contenido pasa a las fotitos de la tapa y esa cara desaparece.
 */
async function insertCoverPages() {
  const all = await db.pages.toArray()
  const left = all.find((p) => p.kind === 'cover')
  let coverId: number
  if (left) {
    coverId = left.id!
    await db.pages.update(coverId, { order: -1 })
  } else {
    coverId = (await db.pages.add({ kind: 'cover', order: -1, background: TRANSPARENT })) as number
  }

  const old = all.find((p) => (p as { kind?: string }).kind === 'cover-right')
  if (!old) return
  const used = new Set(
    (await db.slots.where('pageId').equals(coverId).toArray()).map((s) => s.position),
  )
  const free: number[] = []
  for (let i = COVER_PHOTO_START; i < COVER_PHOTO_START + COVER_PHOTO_COUNT; i++) if (!used.has(i)) free.push(i)
  const slots = (await db.slots.where('pageId').equals(old.id!).toArray()).sort((a, b) => a.position - b.position)
  for (const s of slots) {
    const spot = free.shift()
    if (spot !== undefined) await db.slots.update(s.id!, { pageId: coverId, position: spot })
    else {
      // No cabe: se borra esa imagen (la tapa nueva tiene menos fotitos).
      if (s.cardId !== null) await db.cards.delete(s.cardId)
      await db.slots.delete(s.id!)
    }
  }
  await db.decorations.where('pageId').equals(old.id!).modify({ pageId: coverId })
  await db.pages.delete(old.id!)
}

/** Los binders anteriores a la tapa interior, o con la versión vieja, se acomodan al abrirse. */
export async function ensureCoverPage() {
  await db.transaction('rw', [db.pages, db.slots, db.cards, db.decorations], insertCoverPages)
}

export async function updateCover(values: CoverValues) {
  await db.binder.update('main', { ...values, updatedAt: Date.now() })
  markSaved()
}

export async function acceptNotice() {
  await db.meta.put({ key: 'noticeAccepted', value: true })
  markSaved()
}

/** Pide al navegador que no borre los datos del binder cuando falte espacio. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist()
    }
  } catch {
    // No pasa nada si el navegador no lo soporta.
  }
}

// ---------------------------------------------------------------- páginas

async function appendPage(): Promise<number> {
  const last = await db.pages.orderBy('order').last()
  return (await db.pages.add({
    order: (last?.order ?? -1) + 1,
    background: TRANSPARENT,
    pocketBackground: TRANSPARENT,
  })) as number
}

export async function addPage(): Promise<number> {
  const id = await db.transaction('rw', db.pages, appendPage)
  markSaved()
  return id
}

/** Borra la hoja con sus cards y adornos. Siempre queda al menos una hoja. */
export async function deletePage(pageId: number) {
  await db.transaction('rw', db.pages, db.slots, db.cards, db.decorations, db.photos, async () => {
    const page = await db.pages.get(pageId)
    // La tapa interior no se borra, y siempre queda al menos una hoja.
    if (!page || page.kind) return
    if ((await db.pages.filter((p) => !p.kind).count()) <= 1) return
    const slots = await db.slots.where('pageId').equals(pageId).toArray()
    const cardIds = slots.map((s) => s.cardId).filter((c): c is number => c !== null)
    await db.cards.bulkDelete(cardIds)
    await db.slots.where('pageId').equals(pageId).delete()
    const decos = await db.decorations.where('pageId').equals(pageId).toArray()
    await db.photos.bulkDelete(decos.map((d) => d.photoId).filter((p): p is number => p !== undefined))
    await db.decorations.where('pageId').equals(pageId).delete()
    await db.pages.delete(pageId)
    const leaves = (await db.pages.orderBy('order').toArray()).filter((p) => !p.kind)
    await Promise.all(leaves.map((p, i) => db.pages.update(p.id!, { order: i })))
  })
  markSaved()
}

export async function setPageStyle(
  pageId: number,
  patch: { background?: string; pocketBackground?: string },
) {
  await db.pages.update(pageId, patch)
  markSaved()
}

export async function setAllPagesStyle(patch: { background?: string; pocketBackground?: string }) {
  await db.pages.filter((p) => !p.kind).modify(patch)
  markSaved()
}

// ---------------------------------------------------------------- cards

async function slotAt(spot: Spot) {
  return db.slots.where('[pageId+position]').equals([spot.pageId, spot.position]).first()
}

async function firstFreeOn(pageId: number): Promise<Spot | null> {
  const used = new Set(
    (await db.slots.where('pageId').equals(pageId).toArray())
      .filter((s) => s.cardId !== null)
      .map((s) => s.position),
  )
  for (let position = 0; position < SLOTS_PER_PAGE; position++) {
    if (!used.has(position)) return { pageId, position }
  }
  return null
}

async function firstFree(): Promise<Spot | null> {
  // Las photocards van a los bolsillos de las hojas; las secciones de la tapa se llenan a mano.
  const pages = (await db.pages.orderBy('order').toArray()).filter((p) => !p.kind)
  for (const p of pages) {
    const spot = await firstFreeOn(p.id!)
    if (spot) return spot
  }
  return null
}

/**
 * Guarda una card. Si se indica un bolsillo libre, va ahí; si no, en el primer bolsillo libre
 * del binder, y si todo está lleno crea una hoja nueva.
 */
export async function addCard(blob: Blob, tagIds: number[], target?: Spot | null): Promise<Spot> {
  const spot = await db.transaction('rw', db.pages, db.slots, db.cards, async () => {
    let where: Spot | null = null
    if (target && !(await slotAt(target))?.cardId) where = target
    if (!where) where = await firstFree()
    if (!where) where = { pageId: await appendPage(), position: 0 }
    const cardId = (await db.cards.add({ blob, tagIds, createdAt: Date.now() })) as number
    await db.slots.add({ pageId: where.pageId, position: where.position, cardId })
    return where
  })
  markSaved()
  return spot
}

/** Mueve una card a otro bolsillo; si está ocupado, las dos cards se intercambian. */
export async function moveCard(from: Spot, to: Spot) {
  if (from.pageId === to.pageId && from.position === to.position) return
  await db.transaction('rw', db.slots, async () => {
    const a = await slotAt(from)
    if (!a) return
    const b = await slotAt(to)
    if (b) await db.slots.update(b.id!, { pageId: from.pageId, position: from.position })
    await db.slots.update(a.id!, { pageId: to.pageId, position: to.position })
  })
  markSaved()
}

/** Manda la card al primer bolsillo libre de otra hoja. Devuelve false si esa hoja está llena. */
export async function moveCardToPage(from: Spot, pageId: number): Promise<boolean> {
  let ok = false
  await db.transaction('rw', db.slots, async () => {
    const a = await slotAt(from)
    const free = a ? await firstFreeOn(pageId) : null
    if (a && free) {
      await db.slots.update(a.id!, { pageId: free.pageId, position: free.position })
      ok = true
    }
  })
  if (ok) markSaved()
  return ok
}

export async function removeCard(cardId: number) {
  await db.transaction('rw', db.slots, db.cards, async () => {
    await db.slots.where('pageId').above(-1).filter((s) => s.cardId === cardId).delete()
    await db.cards.delete(cardId)
  })
  markSaved()
}

export async function setCardTags(cardId: number, tagIds: number[]) {
  await db.cards.update(cardId, { tagIds })
  markSaved()
}

// ---------------------------------------------------------------- etiquetas

// Pasteles suaves para las etiquetas (se reparten en orden).
export const TAG_COLORS = ['#fde8f0', '#e6f0fb', '#e8f5ec', '#fff3d6', '#ece4f8', '#fde9dc']

export async function createTag(name: string): Promise<number> {
  const clean = name.trim().slice(0, 24)
  const existing = await db.tags.where('name').equalsIgnoreCase(clean).first()
  if (existing) return existing.id!
  const count = await db.tags.count()
  const id = (await db.tags.add({ name: clean, color: TAG_COLORS[count % TAG_COLORS.length] })) as number
  markSaved()
  return id
}

// ---------------------------------------------------------------- adornos

export async function addDecoration(pageId: number, itemId: string): Promise<number> {
  const id = await db.transaction('rw', db.decorations, async () => {
    const top = await db.decorations.where('pageId').equals(pageId).toArray()
    const z = top.reduce((m, d) => Math.max(m, d.z), 0) + 1
    // Se coloca cerca del centro, con un pequeño desfase para que varios no queden tapados exactos.
    const jitter = (top.length % 5) * 4
    return (await db.decorations.add({
      pageId,
      itemId,
      x: 40 + jitter,
      y: 40 + jitter,
      scale: 30,
      rotation: 0,
      z,
    })) as number
  })
  markSaved()
  return id
}

export async function updateDecoration(id: number, patch: Partial<Decoration>) {
  await db.decorations.update(id, patch)
  markSaved()
}

/** Pega una foto o sticker propio sobre la hoja. */
export async function addPhotoDecoration(
  pageId: number,
  blob: Blob,
  aspect: number,
  frame: boolean,
): Promise<number> {
  const id = await db.transaction('rw', db.decorations, db.photos, async () => {
    const photoId = (await db.photos.add({ blob, createdAt: Date.now() })) as number
    const top = await db.decorations.where('pageId').equals(pageId).toArray()
    const z = top.reduce((m, d) => Math.max(m, d.z), 0) + 1
    const jitter = (top.length % 5) * 4
    return (await db.decorations.add({
      pageId,
      itemId: '',
      photoId,
      aspect,
      frame,
      x: 40 + jitter,
      y: 40 + jitter,
      scale: 38,
      rotation: 0,
      z,
    })) as number
  })
  markSaved()
  return id
}

export async function deleteDecoration(id: number) {
  await db.transaction('rw', db.decorations, db.photos, async () => {
    const d = await db.decorations.get(id)
    if (d?.photoId !== undefined) await db.photos.delete(d.photoId)
    await db.decorations.delete(id)
  })
  markSaved()
}

/** Sube el adorno por encima de los demás de su hoja. */
export async function bringToFront(id: number) {
  const d = await db.decorations.get(id)
  if (!d) return
  const all = await db.decorations.where('pageId').equals(d.pageId).toArray()
  const max = all.reduce((m, x) => Math.max(m, x.z), 0)
  if (d.z < max) await db.decorations.update(id, { z: max + 1 })
}

/** Las etiquetas ya no existen en la app: se borran las que haya (también las de respaldos viejos). */
export async function purgeTags() {
  await db.transaction('rw', db.tags, db.cards, async () => {
    await db.tags.clear()
    await db.cards.toCollection().modify({ tagIds: [] })
  })
}
void purgeTags()
