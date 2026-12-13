import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import {
  bringToFront,
  deleteDecoration,
  updateDecoration,
  type Decoration,
  type Photo,
} from '../db'
import { decoUrl } from '../deco/catalog'
import { photoUrl } from '../lib/cardUrl'

interface Props {
  decos: Decoration[]
  /** Fotos y stickers propios, por id. */
  photos: Map<number, Photo>
  pageRef: RefObject<HTMLDivElement | null>
  selectedId: number | null
  onSelect: (id: number | null) => void
}

type Live = Partial<Pick<Decoration, 'x' | 'y' | 'scale' | 'rotation'>>

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Adornos sobre la hoja: se mueven arrastrando; la esquina inferior escala y gira; la ✕ borra. */
export function DecoLayer({ decos, photos, pageRef, selectedId, onSelect }: Props) {
  const [live, setLive] = useState<Record<number, Live>>({})
  const liveRef = useRef(live)
  liveRef.current = live

  // Suprimir con el teclado borra el adorno seleccionado.
  useEffect(() => {
    if (selectedId === null || !decos.some((d) => d.id === selectedId)) return
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        void deleteDecoration(selectedId)
        onSelect(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedId, decos, onSelect])

  function track(
    d: Decoration,
    e: ReactPointerEvent,
    compute: (ev: PointerEvent, rect: DOMRect) => Live,
  ) {
    const page = pageRef.current
    if (!page) return
    e.stopPropagation()
    e.preventDefault()
    const id = d.id!
    onSelect(id)
    const rect = page.getBoundingClientRect()
    const move = (ev: PointerEvent) => setLive({ [id]: compute(ev, rect) })
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      const patch = liveRef.current[id]
      setLive({})
      if (patch) void updateDecoration(id, patch)
      void bringToFront(id)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  function startMove(d: Decoration, e: ReactPointerEvent) {
    const sx = e.clientX
    const sy = e.clientY
    track(d, e, (ev, rect) => ({
      x: clamp(d.x + ((ev.clientX - sx) / rect.width) * 100, -5, 105),
      y: clamp(d.y + ((ev.clientY - sy) / rect.height) * 100, -5, 105),
    }))
  }

  function startTransform(d: Decoration, e: ReactPointerEvent) {
    const page = pageRef.current
    if (!page) return
    const rect = page.getBoundingClientRect()
    const cx = rect.left + (d.x / 100) * rect.width
    const cy = rect.top + (d.y / 100) * rect.height
    const dist0 = Math.hypot(e.clientX - cx, e.clientY - cy) || 1
    const ang0 = Math.atan2(e.clientY - cy, e.clientX - cx)
    track(d, e, (ev) => {
      const dist = Math.hypot(ev.clientX - cx, ev.clientY - cy)
      const ang = Math.atan2(ev.clientY - cy, ev.clientX - cx)
      return {
        scale: clamp(d.scale * (dist / dist0), 5, 120),
        rotation: d.rotation + ((ang - ang0) * 180) / Math.PI,
      }
    })
  }

  const ordered = [...decos].sort((a, b) => a.z - b.z)

  return (
    <div className="pointer-events-none absolute inset-0">
      {ordered.map((d) => {
        const v = { ...d, ...live[d.id!] }
        const selected = d.id === selectedId
        const photo = d.photoId !== undefined ? photos.get(d.photoId) : undefined
        // Una foto propia todavía cargando no se dibuja.
        if (d.photoId !== undefined && !photo) return null
        const src = photo ? photoUrl(photo) : decoUrl(d.itemId)
        const framed = !!photo && d.frame
        return (
          <div
            key={d.id}
            data-deco
            onPointerDown={(e) => startMove(d, e)}
            className="pointer-events-auto absolute cursor-grab select-none active:cursor-grabbing"
            style={{
              left: `${v.x}%`,
              top: `${v.y}%`,
              width: `${v.scale}%`,
              transform: `translate(-50%, -50%) rotate(${v.rotation}deg)`,
              zIndex: d.z,
              touchAction: 'none',
              ...(framed
                ? { background: '#fff', padding: '3.5%', boxShadow: '0 2px 6px rgba(60,40,60,.3)' }
                : {}),
            }}
          >
            <img
              src={src}
              alt=""
              decoding="sync"
              draggable={false}
              className="pointer-events-none block w-full"
              style={framed ? undefined : { filter: 'drop-shadow(0 1px 2px rgba(60,40,60,.25))' }}
            />
            {selected && (
              <>
                <div className="pointer-events-none absolute inset-0 rounded-sm border border-dashed border-ink/50" />
                <button
                  aria-label="Quitar adorno"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    void deleteDecoration(d.id!)
                    onSelect(null)
                  }}
                  className="absolute -top-3 -left-3 flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs shadow"
                  style={{ transform: `rotate(${-v.rotation}deg)` }}
                >
                  ✕
                </button>
                <div
                  aria-label="Escalar y girar"
                  onPointerDown={(e) => startTransform(d, e)}
                  className="absolute -right-3 -bottom-3 flex h-6 w-6 cursor-nwse-resize items-center justify-center rounded-full bg-rosa text-xs text-rosa-ink shadow"
                  style={{ touchAction: 'none' }}
                >
                  ⤡
                </div>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
