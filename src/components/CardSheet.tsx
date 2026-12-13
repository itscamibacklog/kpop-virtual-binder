import { useState } from 'react'
import { moveCardToPage, removeCard, type Card, type Page, type Spot } from '../db'
import { cardUrl } from '../lib/cardUrl'
import { Sheet } from './Sheet'

interface Props {
  card: Card
  spot: Spot
  pages: Page[]
  onClose: () => void
  /** Cuando se manda la card a otra hoja, para llevar la vista hasta ahí. */
  onMoved: (pageId: number) => void
}

export function CardSheet({ card, spot, pages, onClose, onMoved }: Props) {
  const [confirm, setConfirm] = useState(false)
  const [msg, setMsg] = useState('')

  async function moveTo(pageId: number) {
    if (await moveCardToPage(spot, pageId)) {
      onMoved(pageId)
      onClose()
    } else {
      setMsg('Esa hoja está llena. Elige otra o libera un bolsillo.')
    }
  }

  return (
    <Sheet title="Tu card" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <img
          src={cardUrl(card)}
          alt="Photocard"
          className="mx-auto max-h-[42dvh] rounded-lg shadow-md"
          style={{ aspectRatio: '55 / 85' }}
        />

        {pages.length > 1 && (
          <div>
            <div className="mb-1 text-xs font-semibold tracking-wide text-mute uppercase">
              Mover a otra hoja
            </div>
            <div className="flex flex-wrap gap-1.5">
              {pages.map((p, i) =>
                p.id === spot.pageId ? null : (
                  <button
                    key={p.id}
                    onClick={() => void moveTo(p.id!)}
                    className="rounded-full border border-line px-3 py-1 text-xs"
                  >
                    Hoja {i + 1}
                  </button>
                ),
              )}
            </div>
            {msg && <p className="mt-1 text-xs text-red-600">{msg}</p>}
          </div>
        )}

        <button
          onClick={() => {
            if (!confirm) return setConfirm(true)
            void removeCard(card.id!)
            onClose()
          }}
          className={`rounded-full border px-4 py-2 text-sm ${
            confirm ? 'border-red-300 bg-red-50 text-red-700' : 'border-line text-mute'
          }`}
        >
          {confirm ? '¿Seguro? Se borra esta card. Toca otra vez' : 'Quitar del binder'}
        </button>
      </div>
    </Sheet>
  )
}
