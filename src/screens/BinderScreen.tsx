import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_TITLE } from '../lib/title'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  addCard,
  addPage,
  db,
  deletePage,
  ensureCoverPage,
  moveCard,
  SLOTS_PER_PAGE,
  TRANSPARENT,
  type Binder,
  type Card,
  type Decoration,
  type Page,
  type Photo,
  type Slot,
  type Spot,
  type Tag,
} from '../db'
import { cardUrl, photoUrl } from '../lib/cardUrl'
import { decoUrl } from '../deco/catalog'
import { isPreloaded, preloadImages } from '../lib/preload'
import { CARD_RATIO, isImage } from '../lib/image'
import { useFit, useMediaQuery } from '../lib/hooks'
import { GRAIN, LEATHER_SHEEN } from '../lib/leather'
import {
  FRAME_START,
  isPocketPosition,
  PHOTO_FRAMES,
  POCKET_ROWS,
  slotRatio,
} from '../lib/sections'
import { isSoundOn, playPageTurn, setSoundOn } from '../lib/sound'
import { SaveIndicator } from '../components/SaveIndicator'
import { Sheet } from '../components/Sheet'
import { DecoLayer } from '../components/DecoLayer'
import { AddCardSheet } from '../components/AddCardSheet'
import { CardSheet } from '../components/CardSheet'
import { CustomizeSheet } from '../components/CustomizeSheet'
import { ShareSheet } from '../components/ShareSheet'
import { Cover } from '../components/Cover'
import { Sparkles } from '../components/Sparkles'
import { SlotCell, parseSlotId } from '../components/SlotCell'
import type { RenderFace } from '../lib/tour'

/** Una hoja: 2 photocards de ancho (55 mm) + márgenes, 2 de alto (85 mm). */
const PAGE_RATIO = 134 / 194
const EMPTY: never[] = []
/** Duración del giro de hoja (ms); debe coincidir con las animaciones de index.css. */
const FLIP_MS = 850
/** Franjas en las que se divide la hoja al girar para poder curvarla. */
const LEAF_STRIPS = 5

function layoutOf(w: number) {
  const pad = (w * 8) / 134
  const cw = (w - pad * 2 - pad) / 2
  return { pad, gap: pad, cw, ch: (cw * 85) / 55 }
}

const kindLabel = (p: Page | undefined, n: number) => (p?.kind === 'cover' ? 'Tapa interior' : `Hoja ${n}`)

/**
 * Paginado abajo: solo anterior y siguiente, sin números. "‹" desde la primera vista cierra el binder
 * (vuelve a la portada).
 */
function Pager({
  busy,
  atStart,
  canNext,
  onPrev,
  onNext,
}: {
  busy: boolean
  atStart: boolean
  canNext: boolean
  onPrev: () => void
  onNext: () => void
}) {
  const arrow =
    'flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-line bg-white text-2xl shadow-sm disabled:opacity-30'
  return (
    <nav aria-label="Pasar hojas" className="flex items-center justify-center gap-10">
      <button
        onClick={onPrev}
        disabled={busy}
        aria-label={atStart ? 'Cerrar el binder' : 'Hoja anterior'}
        title={atStart ? 'Cerrar el binder' : 'Hoja anterior'}
        className={arrow}
      >
        ‹
      </button>
      <button onClick={onNext} disabled={busy || !canNext} aria-label="Hoja siguiente" title="Hoja siguiente" className={arrow}>
        ›
      </button>
    </nav>
  )
}

/**
 * El libro abierto también se mueve en 3D, no solo la portada: se inclina suave con el puntero (sin moverse
 * mientras arrastras algo), se balancea muy leve en reposo y tiene el grosor de las hojas detrás.
 */
function BookStage({ children }: { children: ReactNode }) {
  const tilt = useRef<HTMLDivElement>(null)
  const MAX = 5
  return (
    <div
      className="book-3d flex h-full w-full items-center justify-center"
      onPointerMove={(e) => {
        if (e.buttons !== 0 || !tilt.current) return
        const r = e.currentTarget.getBoundingClientRect()
        const px = (e.clientX - r.left) / r.width - 0.5
        const py = (e.clientY - r.top) / r.height - 0.5
        tilt.current.style.setProperty('--ry', `${px * MAX * 2}deg`)
        tilt.current.style.setProperty('--rx', `${-py * MAX * 2}deg`)
      }}
      onPointerLeave={() => {
        tilt.current?.style.setProperty('--ry', '0deg')
        tilt.current?.style.setProperty('--rx', '0deg')
      }}
    >
      <div className="book-sway">
        <div ref={tilt} className="binder-tilt relative">
          {/* Grosor de las hojas, asoma por la derecha y abajo */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              borderRadius: 14,
              transform: 'translate3d(6px, 7px, -16px)',
              background: 'repeating-linear-gradient(90deg, #fffdfb 0 2px, #efe9e4 2px 3px)',
              boxShadow: '8px 14px 26px rgba(60,40,60,.2)',
            }}
          />
          {/* Papel opaco: las hojas con fondo transparente no deben dejar ver el grosor de atrás */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{ borderRadius: 14, transform: 'translate3d(0, 0, -6px)', background: '#fbf8fa' }}
          />
          {children}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ cara (hoja o tapa interior)

interface PageViewProps {
  page: Page
  /** Color de la portada: la tapa interior es del mismo cuero. */
  coverColor: string
  size: { w: number; h: number }
  slots: Slot[]
  cardById: Map<number, Card>
  tagById: Map<number, Tag>
  photoById: Map<number, Photo>
  activeTagId: number | null
  decos: Decoration[]
  selectedDeco: number | null
  onSelectDeco: (id: number | null) => void
  highlight: boolean
  onActivate: () => void
  onAdd: (spot: Spot) => void
  onOpen: (spot: Spot) => void
}

function PageView({
  page,
  coverColor,
  size,
  slots,
  cardById,
  tagById,
  photoById,
  activeTagId,
  decos,
  selectedDeco,
  onSelectDeco,
  highlight,
  onActivate,
  onAdd,
  onOpen,
}: PageViewProps) {
  const ref = useRef<HTMLDivElement>(null)
  const { pad, gap } = layoutOf(size.w)
  const pocketBg = page.pocketBackground ?? TRANSPARENT
  const leather = {
    backgroundColor: coverColor,
    // El grano se puede apagar con --grain (al fotografiar para el video, el filtro SVG sale negro).
    backgroundImage: `${LEATHER_SHEEN}, var(--grain, ${GRAIN})`,
    backgroundSize: '100% 100%, 140px 140px',
  }

  function cellFor(position: number, variant: 'pocket' | 'row' | 'frame') {
    const slot = slots.find((s) => s.position === position && s.cardId !== null)
    const card = slot?.cardId != null ? cardById.get(slot.cardId) : undefined
    const dim = activeTagId !== null && !!card && !card.tagIds.includes(activeTagId)
    return (
      <SlotCell
        key={position}
        spot={{ pageId: page.id!, position }}
        card={card}
        tagById={tagById}
        dim={dim}
        pocketBg={pocketBg}
        variant={variant}
        leather={leather}
        onAdd={onAdd}
        onOpen={onOpen}
      />
    )
  }

  const decoLayer = (
    <DecoLayer
      decos={decos}
      photos={photoById}
      pageRef={ref}
      selectedId={selectedDeco}
      onSelect={onSelectDeco}
    />
  )
  const common = {
    onPointerDown: () => {
      onActivate()
      onSelectDeco(null)
    },
    // isolate: el orden de capas de los adornos (z-index) queda dentro de su hoja. Sin esto, los adornos de la
    // hoja de abajo se pintaban encima de la hoja que gira y se veían en la hoja nueva hasta terminar el giro.
    className: `isolate relative shrink-0 rounded-xl border border-black/5 shadow-[0_6px_18px_rgba(60,40,60,.10)] ${
      highlight ? 'ring-2 ring-rosa/70' : ''
    }`,
  }
  const box = (b: { left: number; top: number; w: number; h: number }) => ({
    left: `${b.left}%`,
    top: `${b.top}%`,
    width: `${b.w}%`,
    height: `${b.h}%`,
  })
  const stitching = (
    <div
      className="pointer-events-none absolute rounded-lg border border-dashed border-white/80"
      style={{ inset: size.w * 0.035 }}
    />
  )

  // ---- tapa izquierda: bolsillos de cuero apilados, uno bajo otro
  if (page.kind === 'cover') {
    return (
      <div ref={ref} {...common} style={{ width: size.w, height: size.h, ...leather }}>
        {stitching}
        {/* Banda elástica de cierre */}
        <div
          className="pointer-events-none absolute rounded-r-md shadow-md"
          style={{
            left: -2,
            top: '15%',
            width: '9%',
            height: '12%',
            ...leather,
            backgroundImage:
              'repeating-linear-gradient(180deg, rgba(0,0,0,.10) 0 2px, rgba(255,255,255,.28) 2px 4px)',
            filter: 'brightness(.93)',
          }}
        />
        {/* Fotitos de distintos tamaños, arriba */}
        {PHOTO_FRAMES.map((b, i) => (
          <div
            key={`f${i}`}
            className="absolute"
            style={{ ...box(b), transform: `rotate(${b.rot ?? 0}deg)` }}
          >
            {cellFor(FRAME_START + i, 'frame')}
          </div>
        ))}
        {/* Bolsillos de cuero apilados, en la mitad de abajo */}
        {POCKET_ROWS.map((b, position) => (
          <div key={position} className="absolute" style={{ ...box(b), zIndex: position + 1 }}>
            {cellFor(position, 'row')}
          </div>
        ))}
        {decoLayer}
        <Sparkles seed={page.id ?? 0} width={size.w} />
      </div>
    )
  }

  // ---- hoja normal: 4 bolsillos de photocard
  const bg = page.background === TRANSPARENT ? 'rgba(255,255,255,.5)' : page.background
  return (
    <div ref={ref} {...common} style={{ width: size.w, height: size.h, padding: pad, background: bg }}>
      <div className="grid h-full w-full grid-cols-2 grid-rows-2" style={{ gap }}>
        {Array.from({ length: SLOTS_PER_PAGE }, (_, position) => cellFor(position, 'pocket'))}
      </div>
      {decoLayer}
      <Sparkles seed={page.id ?? 0} width={size.w} />
    </div>
  )
}

// ------------------------------------------------------------------ hojas (añadir / borrar)

function PagesSheet({
  number,
  total,
  onCover,
  onAdd,
  onDelete,
  onClose,
}: {
  number: number
  total: number
  onCover: boolean
  onAdd: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  return (
    <Sheet title="Añadir o quitar hojas" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-mute">
          Tu binder tiene {total} {total === 1 ? 'hoja' : 'hojas'} además de la tapa interior.{' '}
          {onCover ? 'Estás en la tapa interior.' : `Estás en la hoja ${number}.`}
        </p>
        <button
          onClick={() => {
            onAdd()
            onClose()
          }}
          className="rounded-full bg-rosa px-4 py-2.5 text-sm font-semibold text-rosa-ink"
        >
          Añadir una hoja al final
        </button>
        {!onCover && total > 1 && (
          <button
            onClick={() => {
              if (!confirm) return setConfirm(true)
              onDelete()
              onClose()
            }}
            className={`rounded-full border px-4 py-2 text-sm ${
              confirm ? 'border-red-300 bg-red-50 text-red-700' : 'border-line text-mute'
            }`}
          >
            {confirm
              ? `¿Seguro? Se borran las cards y adornos de la hoja ${number}. Toca otra vez`
              : `Eliminar la hoja ${number}`}
          </button>
        )}
      </div>
    </Sheet>
  )
}

// ------------------------------------------------------------------ pantalla

type SheetName = 'add' | 'customize' | 'pages' | 'share' | null

export function BinderScreen({ binder, onClose }: { binder: Binder; onClose: () => void }) {
  // Los binders anteriores a la tapa interior la reciben al abrirse.
  useEffect(() => {
    void ensureCoverPage()
  }, [])

  const pages = useLiveQuery(() => db.pages.orderBy('order').toArray(), [])
  const tags = useLiveQuery(() => db.tags.toArray(), [], [] as Tag[])
  // Un binder abierto siempre muestra sus dos caras, también en un celular (aunque se vean pequeñas).
  const wide = true
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')

  const [index, setIndex] = useState(0) // cara a la que se quiere ir
  const [shown, setShown] = useState<number | null>(null) // cara que se está mostrando
  const [flip, setFlip] = useState<{ from: number; to: number } | null>(null)
  const [sound, setSound] = useState(isSoundOn)
  const [sheet, setSheet] = useState<SheetName>(null)
  const [queue, setQueue] = useState<File[]>([])
  const [addTarget, setAddTarget] = useState<Spot | null>(null)
  const [openSpot, setOpenSpot] = useState<Spot | null>(null)
  const [selectedDeco, setSelectedDeco] = useState<number | null>(null)
  const [activePageId, setActivePageId] = useState<number | null>(null)
  const [dragCardId, setDragCardId] = useState<number | null>(null)

  // La cara 0 es la tapa interior (izquierda); las hojas son las caras 1, 2, 3… Al abrir: tapa | hoja 1.
  const pageList = pages ?? (EMPTY as Page[])
  const count = pageList.length
  const lastIndex = Math.max(0, count - 1)
  const maxStart = wide ? lastIndex - (lastIndex % 2) : lastIndex
  const clampStart = (i: number) => Math.max(0, Math.min(wide ? i - (i % 2) : i, maxStart))
  const target = clampStart(index)
  const start = shown === null ? target : clampStart(shown)
  const facesAt = (s: number) => pageList.slice(s, s + (wide ? 2 : 1))
  const visible = facesAt(start)
  const flipFaces = flip ? [...facesAt(clampStart(flip.from)), ...facesAt(clampStart(flip.to))] : []
  // Se precargan también la vista anterior, la siguiente y la de destino: así, al girar, la hoja nueva ya
  // tiene sus cards y etiquetas, y se ven moverse con la hoja (sin aparecer de golpe al final).
  const near = wide ? 2 : 1
  const nearFaces = [
    ...facesAt(clampStart(start - near)),
    ...facesAt(clampStart(start + near)),
    ...facesAt(target),
  ]
  const needIds = [...new Set([...visible, ...flipFaces, ...nearFaces].map((p) => p.id!))]
  const idsKey = needIds.join(',')

  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])


  // Lo ya cargado se guarda por hoja y no se borra al cambiar de vista: nada parpadea mientras llega lo nuevo.
  const slotCache = useRef(new Map<number, Slot[]>())
  const decoCache = useRef(new Map<number, Decoration[]>())
  const cardCache = useRef(new Map<number, Card>())
  const photoCache = useRef(new Map<number, Photo>())

  const slotRes = useLiveQuery(
    async () => ({
      ids: needIds,
      rows: needIds.length ? await db.slots.where('pageId').anyOf(needIds).toArray() : [],
    }),
    [idsKey],
  )
  const slots = useMemo(() => {
    if (slotRes) for (const id of slotRes.ids) slotCache.current.set(id, slotRes.rows.filter((r) => r.pageId === id))
    return [...slotCache.current.values()].flat()
  }, [slotRes])
  const decoRes = useLiveQuery(
    async () => ({
      ids: needIds,
      rows: needIds.length ? await db.decorations.where('pageId').anyOf(needIds).toArray() : [],
    }),
    [idsKey],
  )
  const decos = useMemo(() => {
    if (decoRes) for (const id of decoRes.ids) decoCache.current.set(id, decoRes.rows.filter((r) => r.pageId === id))
    return [...decoCache.current.values()].flat()
  }, [decoRes])

  const cardIds = slots.map((s) => s.cardId).filter((c): c is number => c !== null)
  const cardRes = useLiveQuery(
    async () => (await db.cards.bulkGet(cardIds)).filter(Boolean) as Card[],
    [cardIds.join(',')],
  )
  const cards = useMemo(() => {
    for (const c of cardRes ?? []) cardCache.current.set(c.id!, c)
    return [...cardCache.current.values()]
  }, [cardRes])
  const photoIds = decos.map((d) => d.photoId).filter((p): p is number => p !== undefined)
  const photoRes = useLiveQuery(
    async () => (await db.photos.bulkGet(photoIds)).filter(Boolean) as Photo[],
    [photoIds.join(',')],
  )
  const photos = useMemo(() => {
    for (const ph of photoRes ?? []) photoCache.current.set(ph.id!, ph)
    return [...photoCache.current.values()]
  }, [photoRes])

  // Direcciones de todas las imágenes de una hoja (cards, fotos propias y adornos del catálogo).
  const urlsOfPage = (id: number): string[] => {
    const urls: string[] = []
    for (const s of slotCache.current.get(id) ?? []) {
      const c = s.cardId !== null ? cardCache.current.get(s.cardId) : undefined
      if (c) urls.push(cardUrl(c))
    }
    for (const d of decoCache.current.get(id) ?? []) {
      if (d.photoId !== undefined) {
        const ph = photoCache.current.get(d.photoId)
        if (ph) urls.push(photoUrl(ph))
      } else urls.push(decoUrl(d.itemId))
    }
    return urls
  }

  // Se decodifican de antemano las imágenes de las hojas cercanas: al girar ya están listas.
  const [, setImgTick] = useState(0)
  useEffect(() => {
    let alive = true
    const urls = needIds.flatMap(urlsOfPage)
    if (!urls.length || urls.every(isPreloaded)) return
    void preloadImages(urls).then(() => alive && setImgTick((t) => t + 1))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, decos, cards, photos, idsKey])

  // La vista de destino está lista cuando ya llegaron sus cards y sus etiquetas (fotos) y están decodificadas.
  const targetReady = facesAt(target).every((p) => {
    const sl = slotCache.current.get(p.id!)
    const dc = decoCache.current.get(p.id!)
    if (!sl || !dc) return false
    return (
      sl.every((x) => x.cardId === null || cardCache.current.has(x.cardId)) &&
      dc.every((d) => d.photoId === undefined || photoCache.current.has(d.photoId)) &&
      urlsOfPage(p.id!).every(isPreloaded)
    )
  })

  // ----- giro de hoja: se anima el cambio de cara y suena el papel
  useEffect(() => {
    if (!pages || flip) return
    if (shown === null) return setShown(target)
    if (target === shown) return
    if (reduceMotion) return setShown(target)
    // Espera (un instante) a que la hoja de destino tenga sus cards y etiquetas antes de girar
    if (!targetReady) return
    setFlip({ from: shown, to: target })
    playPageTurn(FLIP_MS / 1000)
    timer.current = window.setTimeout(() => {
      setShown(target)
      setFlip(null)
    }, FLIP_MS)
  }, [pages, flip, shown, target, reduceMotion, targetReady])
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id!, c])), [cards])
  const tagById = useMemo(() => new Map(tags.map((t) => [t.id!, t])), [tags])
  const photoById = useMemo(() => new Map(photos.map((p) => [p.id!, p])), [photos])
  const pageById = useMemo(() => new Map(pageList.map((p) => [p.id!, p])), [pageList])

  const [areaEl, setAreaEl] = useState<HTMLDivElement | null>(null)
  const [spreadEl, setSpreadEl] = useState<HTMLDivElement | null>(null)
  const size = useFit(areaEl, wide ? 2 : 1, PAGE_RATIO, 0.88)

  // Cómo se dibuja cualquier cara fuera de la pantalla (para el video del recorrido).
  const renderFace: RenderFace = (page, sz, data) => (
    <PageView
      page={page}
      coverColor={binder.coverColor}
      size={sz}
      slots={data.slots.filter((s) => s.pageId === page.id)}
      cardById={data.cards}
      tagById={data.tags}
      photoById={data.photos}
      activeTagId={null}
      decos={data.decos.filter((d) => d.pageId === page.id)}
      selectedDeco={null}
      onSelectDeco={() => {}}
      highlight={false}
      onActivate={() => {}}
      onAdd={() => {}}
      onOpen={() => {}}
    />
  )
  const renderCover = (back = false) => (
    <Cover
      title={binder.title}
      color={binder.coverColor}
      material={binder.coverMaterial}
      model={binder.coverModel}
      back={back}
      className="w-[300px]"
    />
  )

  const activeId = visible.some((p) => p.id === activePageId) ? activePageId : (visible[0]?.id ?? null)
  const activePage = pageList.find((p) => p.id === activeId)
  const activeIdx = activePage ? pageList.indexOf(activePage) : 0
  const activeLeaf = activeIdx // 0 = tapa interior; hoja n = cara n
  const activeIsCover = !!activePage?.kind

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))

  // ----- navegación
  const step = wide ? 2 : 1
  const busy = flip !== null
  // Desde la primera vista, "anterior" lleva a la portada (el binder cerrado).
  const goPrev = useCallback(() => {
    if (busy) return
    if (start === 0) onClose()
    else setIndex(Math.max(0, start - step))
  }, [busy, start, step, onClose])
  const goNext = useCallback(() => {
    if (!busy) setIndex(Math.min(maxStart, start + step))
  }, [busy, maxStart, start, step])

  // Un adorno seleccionado se suelta al tocar en cualquier otro lado (o con Escape).
  useEffect(() => {
    if (selectedDeco === null) return
    const onDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest('[data-deco]')) setSelectedDeco(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedDeco(null)
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [selectedDeco])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (sheet || tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'ArrowLeft') goPrev()
      if (e.key === 'ArrowRight') goNext()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goPrev, goNext, sheet])

  // ----- añadir imágenes: pegar y arrastrar archivos a cualquier parte de la pantalla
  const addFiles = useCallback((files: File[]) => {
    const imgs = files.filter(isImage)
    if (!imgs.length) return
    setQueue((q) => [...q, ...imgs])
    setSheet('add')
  }, [])

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? [])
      if (files.some(isImage)) {
        e.preventDefault()
        addFiles(files)
      }
    }
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (e.dataTransfer?.files.length) {
        e.preventDefault()
        addFiles(Array.from(e.dataTransfer.files))
      }
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [addFiles])

  async function showPageOf(pageId: number) {
    const ps = await db.pages.orderBy('order').toArray()
    const i = ps.findIndex((p) => p.id === pageId)
    if (i >= 0) setIndex(i)
  }

  function nextInQueue() {
    const rest = queue.slice(1)
    setQueue(rest)
    if (rest.length === 0) setSheet(null)
  }

  async function saveCard(blob: Blob) {
    const spot = await addCard(blob, [], addTarget)
    setAddTarget(null)
    await showPageOf(spot.pageId)
    nextInQueue()
  }

  async function newPage() {
    const id = await addPage()
    await showPageOf(id)
  }

  // ----- arrastrar imágenes entre lugares del mismo tipo (bolsillos, fotos o bolsillos de la tapa)
  function onDragStart(e: DragStartEvent) {
    const spot = parseSlotId(e.active.id)
    const slot = spot && slots.find((s) => s.pageId === spot.pageId && s.position === spot.position)
    setDragCardId(slot?.cardId ?? null)
  }
  function onDragEnd(e: DragEndEvent) {
    setDragCardId(null)
    const from = parseSlotId(e.active.id)
    const to = e.over ? parseSlotId(e.over.id) : null
    if (!from || !to) return
    // Solo entre lugares del mismo tipo: bolsillos de photocard, bolsillos de la tapa o fotitos de la tapa.
    const group = (s: Spot) =>
      pageById.get(s.pageId)?.kind === 'cover' ? (isPocketPosition(s.position) ? 'tapa-bolsillo' : 'tapa-foto') : 'hoja'
    if (group(from) === group(to)) void moveCard(from, to)
  }

  const openSlot = openSpot
    ? slots.find((s) => s.pageId === openSpot.pageId && s.position === openSpot.position)
    : undefined
  const openCard = openSlot?.cardId != null ? cardById.get(openSlot.cardId) : undefined
  const openOnCover = openSpot ? !!pageById.get(openSpot.pageId)?.kind : false
  const dragCard = dragCardId !== null ? cardById.get(dragCardId) : undefined
  const dragOnCover = (() => {
    const slot = slots.find((s) => s.cardId === dragCardId)
    return slot ? !!pageById.get(slot.pageId)?.kind : false
  })()
  const { cw, ch } = layoutOf(size.w)

  // Recorte según dónde va la imagen: photocard vertical, bolsillo de la tapa o foto del collage.
  const targetKind = addTarget ? pageById.get(addTarget.pageId)?.kind : undefined
  const cropAspect = addTarget ? slotRatio(targetKind, addTarget.position, CARD_RATIO) : CARD_RATIO
  const addHeading =
    targetKind === 'cover' && addTarget
      ? isPocketPosition(addTarget.position)
        ? 'Meter en el bolsillo'
        : 'Pegar foto'
      : 'Añadir card'

  if (!pages) return null

  // Cara 0 = tapa interior; las hojas son las caras 1, 2, 3… (hoja n = cara n).
  const leaves = Math.max(0, count - 1)

  // ----- una cara: interactiva (la que se ve quieta) o sin interacción (durante el giro)
  const face = (p: Page | undefined, interactive: boolean): ReactNode => {
    if (!p) {
      return (
        <div
          className="shrink-0 rounded-xl border border-black/5 bg-white/40"
          style={{ width: size.w, height: size.h }}
        />
      )
    }
    const node = (
      <PageView
        key={p.id}
        page={p}
        coverColor={binder.coverColor}
        size={size}
        slots={slots.filter((s) => s.pageId === p.id)}
        cardById={cardById}
        tagById={tagById}
        photoById={photoById}
        activeTagId={null}
        decos={decos.filter((d) => d.pageId === p.id)}
        selectedDeco={interactive ? selectedDeco : null}
        onSelectDeco={interactive ? setSelectedDeco : () => {}}
        highlight={interactive && wide && sheet === 'customize' && p.id === activeId}
        onActivate={() => interactive && setActivePageId(p.id!)}
        onAdd={(spot) => {
          if (!interactive) return
          setAddTarget(spot)
          setSheet('add')
        }}
        onOpen={(spot) => interactive && setOpenSpot(spot)}
      />
    )
    return interactive ? node : <div className="pointer-events-none">{node}</div>
  }

  // ----- giro 3D: la hoja gira sobre el lomo; debajo se va descubriendo la cara nueva
  const flipView = (() => {
    if (!flip) return null
    const from = facesAt(clampStart(flip.from))
    const to = facesAt(clampStart(flip.to))
    const forward = flip.to > flip.from
    const base = wide
      ? forward
        ? [from[0], to[1]]
        : [to[0], from[1]]
      : [forward ? to[0] : from[0]]
    const front = wide ? (forward ? from[1] : to[1]) : forward ? from[0] : to[0]
    const back = wide ? (forward ? to[0] : from[0]) : undefined
    const blank = (
      <div
        className="rounded-xl border border-black/5 bg-[#f6f1ee]"
        style={{ width: size.w, height: size.h }}
      />
    )
    const N = LEAF_STRIPS
    const sw = size.w / N
    // Una copia de la cara recortada a su franja. Cada copia tiene su propio DndContext para no repetir ids.
    const slice = (page: Page | undefined, index: number, side: 'front' | 'back', radius: string): ReactNode => (
      <div className={`leaf-face strip-face ${side === 'back' ? 'back' : ''}`} style={{ borderRadius: radius }}>
        <div className="absolute top-0" style={{ left: -index * sw }}>
          <DndContext>{page ? face(page, false) : blank}</DndContext>
        </div>
        <div className="strip-shade" />
      </div>
    )
    const strip = (i: number): ReactNode => {
      const first = i === 0
      const last = i === N - 1
      return (
        <div
          key={i}
          className={`strip ${first ? '' : forward ? 'strip-fwd' : 'strip-rev'}`}
          style={{
            left: first ? 0 : sw,
            width: sw + (last ? 0 : 0.8), // un pelín de traslape: no se ve la costura entre franjas
            height: size.h,
            ['--k' as string]: i / (N - 1),
          }}
        >
          {slice(front, i, 'front', `${first ? 12 : 0}px ${last ? 12 : 0}px ${last ? 12 : 0}px ${first ? 12 : 0}px`)}
          {slice(back, N - 1 - i, 'back', `${first ? 12 : 0}px ${last ? 12 : 0}px ${last ? 12 : 0}px ${first ? 12 : 0}px`)}
          {!last && strip(i + 1)}
        </div>
      )
    }
    return (
      <div className="flip-stage pointer-events-auto relative flex items-center">
        {base.map((p, i) => (
          <div key={i}>{face(p, false)}</div>
        ))}
        {/* La hoja es una tira de franjas encadenadas: cada una se dobla un poco más que la anterior mientras
            gira, así la hoja se curva como papel de verdad (la punta libre se queda atrás y luego se alisa). */}
        <div
          className={`leaf absolute top-0 z-10 ${forward ? 'leaf-fwd' : 'leaf-back'}`}
          style={{ left: wide ? size.w : 0, width: size.w, height: size.h }}
        >
          {strip(0)}
        </div>
      </div>
    )
  })()

  return (
    <main className="mx-auto flex h-full max-w-5xl flex-col">
      {/* barra superior */}
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <button
          onClick={() => setSheet('customize')}
          className="h-10 rounded-full border border-line bg-white px-3 text-sm font-semibold shadow-sm"
        >
          🎨 Personalizar
        </button>
        <button
          onClick={() => setSheet('pages')}
          className="h-10 rounded-full border border-line bg-white px-3 text-sm font-semibold shadow-sm"
        >
          Añadir o quitar hojas
        </button>
        <div className="flex-1" />
        <button
          onClick={() => setSheet('share')}
          aria-label="Compartir y respaldo"
          title="Compartir y respaldo"
          className="text-base"
        >
          📤
        </button>
        <button
          onClick={() => {
            setSoundOn(!sound)
            setSound(!sound)
          }}
          aria-label={sound ? 'Silenciar el sonido de las hojas' : 'Activar el sonido de las hojas'}
          title={sound ? 'Sonido de hojas: activado' : 'Sonido de hojas: silenciado'}
          className="text-sm"
        >
          {sound ? '🔊' : '🔇'}
        </button>
        <SaveIndicator compact />
      </div>

      {/* caras */}
      <div ref={setAreaEl} className="relative flex min-h-0 flex-1 items-center justify-center px-3">
        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
          <BookStage>
          {flipView ?? (
            <div ref={setSpreadEl} className="pointer-events-auto relative flex items-center">
              {visible.map((p) => face(p, true))}
              {wide && visible.length === 1 && (
                <button
                  onClick={() => void newPage()}
                  className="flex shrink-0 items-center justify-center rounded-xl border-2 border-dashed border-line text-sm text-mute"
                  style={{ width: size.w, height: size.h }}
                >
                  + Añadir hoja
                </button>
              )}
              {/* Pliegue del lomo, muy suave */}
              {visible.length === 2 && (
                <div className="pointer-events-none absolute inset-y-2 left-1/2 w-px bg-black/10" />
              )}
            </div>
          )}
          </BookStage>
          <DragOverlay>
            {dragCard && (
              <img
                src={cardUrl(dragCard)}
                alt=""
                draggable={false}
                className="rounded-md shadow-2xl"
                style={{
                  width: dragOnCover ? size.w * 0.4 : cw,
                  height: dragOnCover ? size.w * 0.28 : ch,
                  objectFit: 'cover',
                  transform: 'rotate(3deg)',
                }}
              />
            )}
          </DragOverlay>
        </DndContext>
      </div>

      {/* paginado: abajo, solo anterior / siguiente */}
      <div className="relative z-30 px-4 pt-2 pb-4">
        <Pager busy={busy} atStart={start === 0} canNext={start < maxStart} onPrev={goPrev} onNext={goNext} />
      </div>

      {/* ventanas */}
      {sheet === 'add' && (
        <AddCardSheet
          queue={queue}
          aspect={cropAspect}
          heading={addHeading}
          onFiles={addFiles}
          onReplace={(file) => setQueue((q) => [file, ...q.slice(1)])}
          onSave={saveCard}
          onSkip={nextInQueue}
          onClose={() => {
            setSheet(null)
            setQueue([])
            setAddTarget(null)
          }}
        />
      )}
      {sheet === 'customize' && activePage && (
        <CustomizeSheet
          page={activePage}
          pageLabel={kindLabel(activePage, activeLeaf)}
          onSelectDeco={setSelectedDeco}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'pages' && activePage && (
        <PagesSheet
          number={activeLeaf}
          total={leaves}
          onCover={activeIsCover}
          onAdd={() => void newPage()}
          onDelete={() => {
            void deletePage(activePage.id!)
            setIndex((i) => Math.max(0, i - 1))
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'share' && (
        <ShareSheet
          title={binder.title || DEFAULT_TITLE}
          coverColor={binder.coverColor}
          coverModel={binder.coverModel}
          soundOn={sound}
          renderFace={renderFace}
          renderCover={renderCover}
          getSpreadEl={() => spreadEl}
          onClose={() => setSheet(null)}
        />
      )}
      {openSpot && openCard && (
        <CardSheet
          card={openCard}
          spot={openSpot}
          // Lo que está en la tapa no se mueve a las hojas (tiene otra proporción).
          pages={openOnCover ? [] : pageList.filter((p) => !p.kind)}
          onClose={() => setOpenSpot(null)}
          onMoved={(pageId) => void showPageOf(pageId)}
        />
      )}
    </main>
  )
}
