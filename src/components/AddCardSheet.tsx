import { useEffect, useRef, useState } from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { cropToBlob, isImage, prepareForCrop } from '../lib/image'
import { Sheet } from './Sheet'

interface Props {
  /** Imágenes pendientes: la primera es la que se está recortando. */
  queue: File[]
  /** Proporción ancho/alto del recorte: photocard vertical o sección horizontal de la tapa. */
  aspect: number
  /** Texto del encabezado según dónde se va a guardar. */
  heading: string
  onFiles: (files: File[]) => void
  /** Cambia la imagen que se está recortando por otra, sin salir de la ventana. */
  onReplace: (file: File) => void
  onSave: (blob: Blob) => Promise<void>
  onSkip: () => void
  onClose: () => void
}

export function AddCardSheet({
  queue,
  aspect,
  heading,
  onFiles,
  onReplace,
  onSave,
  onSkip,
  onClose,
}: Props) {
  const current = queue[0]
  const [src, setSrc] = useState<string>()
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // true cuando la imagen ya está lista y el recorte ya se calculó (hasta entonces, guardar no tiene qué guardar).
  const [ready, setReady] = useState(false)
  const area = useRef<Area | null>(null)
  const [pasteMsg, setPasteMsg] = useState('')
  const swap = useRef<HTMLInputElement>(null)

  // La imagen actual se prepara (se reduce si es enorme) y se muestra desde una URL temporal.
  useEffect(() => {
    setSrc(undefined)
    setReady(false)
    area.current = null
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setError('')
    if (!current) return
    let alive = true
    let url: string | undefined
    prepareForCrop(current)
      .then((blob) => {
        if (!alive) return
        url = URL.createObjectURL(blob)
        setSrc(url)
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'No se pudo abrir esa imagen'))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [current])

  function pick(files: FileList | null) {
    if (files) onFiles(Array.from(files).filter(isImage))
  }

  /** Toma una imagen del portapapeles (la que copiaste) y la lleva al recorte. */
  async function pasteImage() {
    setPasteMsg('')
    try {
      const items = await navigator.clipboard.read()
      const files: File[] = []
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'))
        if (type) files.push(new File([await item.getType(type)], 'imagen-pegada', { type }))
      }
      if (files.length === 0) {
        setPasteMsg('No hay ninguna imagen copiada. Copia una imagen y vuelve a intentarlo.')
        return
      }
      onFiles(files)
    } catch {
      setPasteMsg('El navegador no dejó leer el portapapeles. Prueba pegando con Ctrl + V.')
    }
  }

  async function save() {
    if (!src || !area.current) {
      setError('La imagen todavía se está preparando; espera un momento.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const blob = await cropToBlob(src, area.current, aspect)
      await onSave(blob)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la imagen')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={current ? 'Recorta tu imagen' : heading} onClose={onClose}>
      {!current ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            e.stopPropagation()
            pick(e.dataTransfer.files)
          }}
          className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-line p-6 text-center"
        >
          <p className="text-sm text-mute">
            Arrastra tus imágenes aquí, pégalas con <b>Ctrl + V</b> o súbelas desde tu dispositivo.
          </p>
          {/* Es una etiqueta con el campo de archivo dentro: abre el selector sin depender de un clic por código */}
          <label className="cursor-pointer rounded-full bg-rosa px-5 py-2 text-sm font-semibold text-rosa-ink">
            Subir archivo
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                pick(e.target.files)
                e.target.value = ''
              }}
            />
          </label>
          {/* Otra forma de subir: copiar una imagen y pegarla con este botón */}
          <button
            onClick={() => void pasteImage()}
            className="rounded-full border border-line px-4 py-1.5 text-xs font-semibold"
          >
            📋 Pegar imagen copiada
          </button>
          {pasteMsg && <p className="text-xs text-red-600">{pasteMsg}</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="relative h-72 overflow-hidden rounded-xl bg-ink/10">
            {src && (
              <Cropper
                image={src}
                crop={crop}
                zoom={zoom}
                aspect={aspect}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={(_, pixels) => {
                  area.current = pixels
                  setReady(true)
                }}
              />
            )}
            {!src && !error && (
              <div className="flex h-full items-center justify-center text-sm text-mute">
                Preparando la imagen…
              </div>
            )}
            {!src && error && (
              <div className="flex h-full items-center justify-center p-4 text-center text-sm text-red-600">
                {error}
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <label className="flex flex-1 items-center gap-3 text-xs text-mute">
              Zoom
              <input
                type="range"
                min={1}
                max={4}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="flex-1 accent-[#f2a7c3]"
              />
            </label>
            {/* Elegir otra imagen sin cerrar la ventana */}
            <button
              onClick={() => swap.current?.click()}
              disabled={busy}
              className="rounded-full border border-line px-3 py-1 text-xs font-semibold"
            >
              🔄 Cambiar foto
            </button>
            <input
              ref={swap}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file && isImage(file)) onReplace(file)
                e.target.value = ''
              }}
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex items-center gap-3">
            <button
              onClick={onSkip}
              disabled={busy}
              className="rounded-full border border-line px-4 py-2 text-sm text-mute"
            >
              Omitir
            </button>
            <button
              onClick={() => void save()}
              disabled={busy || !ready}
              className="flex-1 rounded-full bg-rosa px-4 py-2.5 text-sm font-semibold text-rosa-ink disabled:opacity-60"
            >
              {busy ? 'Guardando…' : ready ? 'Guardar en el binder' : error ? 'No se puede guardar' : 'Preparando…'}
            </button>
          </div>
          {queue.length > 1 && (
            <p className="text-center text-xs text-mute">Faltan {queue.length - 1} más por recortar</p>
          )}
        </div>
      )}
    </Sheet>
  )
}
