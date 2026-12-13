import { useEffect, useRef, useState } from 'react'
import {
  addDecoration,
  addPhotoDecoration,
  setAllPagesStyle,
  setPageStyle,
  TRANSPARENT,
  type Page,
} from '../db'
import { categoriesOf, decoKey, decoThumb, DECO_STYLES } from '../deco/catalog'
import { isImage, toStickerBlob } from '../lib/image'
import { Sheet } from './Sheet'

const COLORS = ['#ffffff', '#fde8f0', '#e6f0fb', '#e8f5ec', '#fff3d6', '#ece4f8']

type Tab = 'adornos' | 'fotos' | 'fondo'

interface Props {
  page: Page
  /** "Hoja 3" o "Tapa interior" */
  pageLabel: string
  onSelectDeco: (id: number) => void
  onClose: () => void
}

function Swatches({ value, onPick }: { value: string; onPick: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2.5">
      {[TRANSPARENT, ...COLORS].map((c) => (
        <button
          key={c}
          aria-label={c === TRANSPARENT ? 'Transparente' : `Color ${c}`}
          aria-pressed={c === value}
          onClick={() => onPick(c)}
          className={`h-8 w-8 rounded-full border border-line ${
            c === value ? 'outline-2 outline-offset-2 outline-ink' : ''
          }`}
          style={
            c === TRANSPARENT
              ? {
                  background:
                    'conic-gradient(#e6e6ea 25%, #fff 0 50%, #e6e6ea 0 75%, #fff 0) 0 0 / 10px 10px',
                }
              : { background: c }
          }
        />
      ))}
    </div>
  )
}

export function CustomizeSheet({ page, pageLabel, onSelectDeco, onClose }: Props) {
  // Las caras de la tapa interior usan el color de la portada: no tienen fondo para elegir.
  const isCover = !!page.kind
  const [tab, setTab] = useState<Tab>('adornos')
  const [styleIdx, setStyleIdx] = useState(0)
  const style = DECO_STYLES[styleIdx]
  const categories = categoriesOf(style)
  const [category, setCategory] = useState(categories[0])
  const [added, setAdded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const photoInput = useRef<HTMLInputElement>(null)

  // Al cambiar de estilo se vuelve a la primera categoría de ese estilo.
  useEffect(() => {
    setCategory(categoriesOf(DECO_STYLES[styleIdx])[0])
  }, [styleIdx])

  useEffect(() => {
    if (!added) return
    const t = setTimeout(() => setAdded(false), 1400)
    return () => clearTimeout(t)
  }, [added])

  const items = style.items.filter((i) => i.category === category)

  async function add(id: string) {
    const decoId = await addDecoration(page.id!, decoKey(style.slug, id))
    onSelectDeco(decoId)
    setAdded(true)
  }

  async function addPhotos(files: FileList | null) {
    if (!files) return
    setBusy(true)
    setError('')
    try {
      for (const file of Array.from(files).filter(isImage)) {
        const { blob, aspect, frame } = await toStickerBlob(file)
        onSelectDeco(await addPhotoDecoration(page.id!, blob, aspect, frame))
      }
      setAdded(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo pegar la imagen')
    } finally {
      setBusy(false)
    }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'adornos', label: 'Adornos' },
    { id: 'fotos', label: 'Mis fotos' },
    // La tapa interior usa el color de la portada: no tiene fondo para elegir.
    ...(isCover ? [] : [{ id: 'fondo' as const, label: 'Fondos' }]),
  ]

  return (
    <Sheet title="Personalizar" onClose={onClose} modeless>
      <div className="mb-3 flex items-center gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-full border px-4 py-1 text-sm ${
              tab === t.id ? 'border-ink font-semibold' : 'border-line text-mute'
            }`}
          >
            {t.label}
          </button>
        ))}
        <span className="ml-auto text-xs whitespace-nowrap text-mute">{pageLabel}</span>
      </div>

      {tab === 'fondo' && !isCover && (
        <div className="flex flex-col gap-4">
          <section>
            <div className="mb-2 text-xs font-semibold tracking-wide text-mute uppercase">Fondo de la hoja</div>
            <Swatches
              value={page.background}
              onPick={(c) => void setPageStyle(page.id!, { background: c })}
            />
          </section>
          <section>
            <div className="mb-2 text-xs font-semibold tracking-wide text-mute uppercase">Bolsillos</div>
            <Swatches
              value={page.pocketBackground ?? TRANSPARENT}
              onPick={(c) => void setPageStyle(page.id!, { pocketBackground: c })}
            />
          </section>
          <button
            onClick={() =>
              void setAllPagesStyle({
                background: page.background,
                pocketBackground: page.pocketBackground ?? TRANSPARENT,
              })
            }
            className="self-start rounded-full border border-line px-4 py-1.5 text-sm text-mute"
          >
            Aplicar a todas las hojas
          </button>
        </div>
      )}

      {tab === 'fotos' && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-line p-5 text-center">
          <p className="text-sm text-mute">
            Pega tus propias fotos, recortes o stickers. Las fotos JPG llevan marco blanco; los PNG con fondo
            transparente se pegan como sticker.
          </p>
          <button
            onClick={() => photoInput.current?.click()}
            disabled={busy}
            className="rounded-full bg-rosa px-5 py-2 text-sm font-semibold text-rosa-ink disabled:opacity-60"
          >
            {busy ? 'Pegando…' : 'Subir foto o sticker'}
          </button>
          <input
            ref={photoInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              void addPhotos(e.target.files)
              e.target.value = ''
            }}
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <p className="h-4 text-xs text-mute">
            {added ? 'Pegada ✓ muévela, gírala o escálala en la hoja' : ''}
          </p>
        </div>
      )}

      {tab === 'adornos' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {DECO_STYLES.map((s, i) => (
              <button
                key={s.slug}
                aria-pressed={i === styleIdx}
                onClick={() => setStyleIdx(i)}
                className={`rounded-full border px-3 py-1 text-sm ${
                  i === styleIdx ? 'border-ink bg-white font-semibold' : 'border-line text-mute'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>

          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {categories.map((c) => (
              <button
                key={c}
                aria-pressed={c === category}
                onClick={() => setCategory(c)}
                className={`shrink-0 rounded-full px-3 py-0.5 text-xs ${
                  c === category ? 'bg-rosa-soft font-semibold text-rosa-ink' : 'bg-line/50 text-mute'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {items.map((i) => {
              const key = decoKey(style.slug, i.id)
              return (
                <button
                  key={key}
                  onClick={() => void add(i.id)}
                  aria-label={`Añadir ${i.id.replaceAll('_', ' ')}`}
                  className="flex aspect-square items-center justify-center rounded-xl border border-line bg-[#faf7fa] p-1.5 hover:border-ink/40"
                >
                  <img
                    src={decoThumb(key)}
                    alt=""
                    loading="lazy"
                    draggable={false}
                    className="max-h-full max-w-full object-contain"
                  />
                </button>
              )
            })}
          </div>
          <p className="h-4 text-center text-xs text-mute">
            {added ? 'Añadido ✓ muévelo, gíralo o escálalo en la hoja' : 'Toca un adorno para ponerlo en la hoja'}
          </p>
        </div>
      )}
    </Sheet>
  )
}
