import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { TRANSPARENT, type Card, type Spot, type Tag } from '../db'
import { cardUrl } from '../lib/cardUrl'
import { FLAP } from '../lib/sections'

export const slotId = (s: Spot) => `slot:${s.pageId}:${s.position}`
export function parseSlotId(id: unknown): Spot | null {
  const m = /^slot:(\d+):(\d+)$/.exec(String(id))
  return m ? { pageId: Number(m[1]), position: Number(m[2]) } : null
}

export type SlotVariant = 'pocket' | 'row' | 'frame'

interface Props {
  spot: Spot
  card?: Card
  tagById: Map<number, Tag>
  dim: boolean
  pocketBg: string
  /**
   * 'pocket': photocard vertical de una hoja.
   * 'row': bolsillo de cuero apilado de la tapa izquierda.
   * 'frame': foto pegada de la tapa derecha.
   */
  variant?: SlotVariant
  /** Cuero del bolsillo (para la variante 'row'). */
  leather?: CSSProperties
  onAdd: (spot: Spot) => void
  onOpen: (spot: Spot) => void
}

/** Un lugar donde se guarda una imagen; se arrastra para cambiarla de sitio. */
export function SlotCell({
  spot,
  card,
  dim,
  pocketBg,
  variant = 'pocket',
  leather,
  onAdd,
  onOpen,
}: Props) {
  const id = slotId(spot)
  const drop = useDroppable({ id })
  const drag = useDraggable({ id, disabled: !card })
  const ref = (el: HTMLElement | null) => {
    drop.setNodeRef(el)
    drag.setNodeRef(el)
  }

  // Un bolsillo vacío se abre al soltar el clic cerca de donde se apretó (un clic de touchpad se mueve un poco y,
  // con un "click" estricto, a veces no se registraba). Si el clic llega de todos modos, se ignora el repetido.
  const pressed = useRef<{ x: number; y: number } | null>(null)
  const firedAt = useRef(0)
  const fireAdd = () => {
    firedAt.current = performance.now()
    onAdd(spot)
  }
  const handlers = card
    ? {
        ...drag.attributes,
        ...drag.listeners,
        onClick: () => onOpen(spot),
        role: 'button',
        tabIndex: 0,
        'aria-label': 'Abrir imagen',
      }
    : {
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
          pressed.current = { x: e.clientX, y: e.clientY }
        },
        onPointerUp: (e: PointerEvent<HTMLElement>) => {
          const p = pressed.current
          pressed.current = null
          if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 16) fireAdd()
        },
        onPointerCancel: () => {
          pressed.current = null
        },
        onClick: () => {
          if (performance.now() - firedAt.current > 600) fireAdd()
        },
        onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            fireAdd()
          }
        },
        role: 'button',
        tabIndex: 0,
        'aria-label': 'Añadir imagen aquí',
      }
  const common = {
    userSelect: 'none' as const,
    WebkitUserSelect: 'none' as const,
    touchAction: card ? ('none' as const) : ('manipulation' as const),
    opacity: dim && !drag.isDragging ? 0.25 : undefined,
    cursor: card ? 'grab' : 'pointer',
  }
  const ring = `${drop.isOver ? 'ring-2 ring-rosa' : ''} ${drag.isDragging ? 'opacity-30' : ''}`
  const img = card && (
    <img
      src={cardUrl(card)}
      alt=""
      decoding="sync"
      draggable={false}
      className="pointer-events-none h-full w-full object-cover"
    />
  )

  // ---- bolsillo de cuero: ventana con lo que hay dentro + frente de cuero cosido
  if (variant === 'row') {
    return (
      <div
        ref={ref}
        {...handlers}
        className={`relative h-full w-full transition-opacity ${ring}`}
        style={common}
      >
        <div
          className="absolute inset-x-0 top-0 overflow-hidden rounded-t-lg"
          style={{
            height: `${(1 - FLAP) * 100 + 4}%`,
            background: card ? '#fff' : 'rgba(0,0,0,.16)',
            boxShadow: 'inset 0 2px 5px rgba(0,0,0,.18)',
          }}
        >
          {card ? (
            img
          ) : (
            <div
              className="flex h-full items-start justify-center truncate px-1 pt-[7%] font-medium text-white/90"
              style={{ fontSize: 'clamp(7px, 2.4vw, 11px)' }}
            >
              <span className="truncate">+ foto, ticket, sticker o papel</span>
            </div>
          )}
        </div>
        <div
          className="absolute inset-x-0 bottom-0 rounded-t-xl"
          style={{
            height: `${FLAP * 100}%`,
            ...leather,
            boxShadow: '0 -2px 6px rgba(60,30,40,.25), inset 0 1.5px 0 rgba(255,255,255,.55)',
          }}
        >
          {/* Costura del borde del bolsillo */}
          <div className="pointer-events-none absolute inset-x-2 top-[5px] border-t-[1.5px] border-dashed border-white/85" />
        </div>
      </div>
    )
  }

  // ---- foto pegada de la tapa derecha
  if (variant === 'frame') {
    return (
      <div
        ref={ref}
        {...handlers}
        className={`relative h-full w-full transition-opacity ${ring} ${card ? 'bg-white p-[3.5%] shadow-[0_3px_8px_rgba(60,30,40,.3)]' : ''}`}
        style={{
          ...common,
          border: card ? undefined : '1.5px dashed rgba(255,255,255,.85)',
          background: card ? undefined : 'rgba(0,0,0,.08)',
          borderRadius: card ? 2 : 6,
        }}
      >
        {card ? (
          <>
            <div className="h-full w-full overflow-hidden">{img}</div>
          </>
        ) : (
          <div
            className="flex h-full items-center justify-center font-medium text-white/90"
            style={{ fontSize: 'clamp(7px, 2.6vw, 12px)' }}
          >
            + foto
          </div>
        )}
      </div>
    )
  }

  // ---- bolsillo de photocard de una hoja
  const bg = pocketBg === TRANSPARENT ? 'rgba(255,255,255,.14)' : pocketBg
  return (
    <div
      ref={ref}
      {...handlers}
      className={`relative h-full w-full overflow-hidden rounded-md transition-[opacity,box-shadow] ${ring}`}
      style={{
        ...common,
        background: bg,
        border: card ? '1.5px solid rgba(70,60,80,.25)' : '1.5px dashed rgba(70,60,80,.28)',
        boxShadow: card ? 'inset 0 0 0 1px rgba(255,255,255,.5)' : undefined,
      }}
    >
      {card ? (
        <>
          {img}
        </>
      ) : (
        <div className="flex h-full items-center justify-center text-2xl text-mute/70">+</div>
      )}
    </div>
  )
}
