import type { CoverModel } from '../db'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toPng } from 'html-to-image'
import { exportBackup, importBackup } from '../lib/backup'
import { downloadBlob, today } from '../lib/download'
import { recordTour, type RenderFace, type TourFormat } from '../lib/tour'
import { Sheet } from './Sheet'

interface Props {
  title: string
  coverColor: string
  coverModel?: CoverModel
  soundOn: boolean
  renderFace: RenderFace
  renderCover: (back: boolean) => ReactNode
  /** Elemento con las caras que se ven ahora, para guardarlas como imagen. */
  getSpreadEl: () => HTMLElement | null
  onClose: () => void
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'binder'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-b border-line pb-4 last:border-0">
      <div className="text-xs font-semibold tracking-wide text-mute uppercase">{title}</div>
      {children}
    </section>
  )
}

export function ShareSheet({
  title,
  coverColor,
  coverModel,
  soundOn,
  renderFace,
  renderCover,
  getSpreadEl,
  onClose,
}: Props) {
  const [format, setFormat] = useState<TourFormat>('vertical')
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null)
  const [video, setVideo] = useState<{ url: string; ext: string } | null>(null)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [confirmImport, setConfirmImport] = useState<File | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // Solo en desarrollo: deja a mano la grabación para poder probar cuadros sueltos desde la consola.
  useEffect(() => {
    if (import.meta.env.DEV) {
      Object.assign(window, { __tour: { recordTour, title, coverColor, coverModel, renderFace, renderCover } })
    }
  }, [title, coverColor, coverModel, renderFace, renderCover])

  // La URL del video se libera al cerrar la ventana.
  useEffect(
    () => () => {
      if (video) URL.revokeObjectURL(video.url)
    },
    [video],
  )

  async function makeVideo() {
    setError('')
    setMsg('')
    setVideo(null)
    setProgress({ label: 'Preparando…', pct: 1 })
    try {
      const { blob, ext } = await recordTour({
        title,
        coverColor,
        coverModel,
        format,
        withSound: soundOn,
        renderFace,
        renderCover,
        onProgress: (label, pct) => setProgress({ label, pct }),
      })
      setVideo({ url: URL.createObjectURL(blob), ext })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear el video')
    } finally {
      setProgress(null)
    }
  }

  async function saveImage() {
    const el = getSpreadEl()
    if (!el) return
    setError('')
    setMsg('')
    // Mientras se fotografía se apaga el grano del cuero (no se captura bien) y se restaura al terminar.
    el.classList.add('no-anim')
    try {
      const url = await toPng(el, { pixelRatio: 2, backgroundColor: '#faf7fa' })
      const blob = await (await fetch(url)).blob()
      downloadBlob(blob, `${slug(title)}-${today()}.png`)
      setMsg('Imagen guardada ✓')
    } catch {
      setError('No se pudo guardar la imagen. Intenta de nuevo.')
    } finally {
      el.classList.remove('no-anim')
    }
  }

  async function backup() {
    setError('')
    setMsg('')
    try {
      const n = await exportBackup()
      setMsg(`Respaldo guardado ✓ (${n} imágenes)`)
    } catch {
      setError('No se pudo crear el respaldo.')
    }
  }

  async function restore(file: File) {
    setError('')
    setMsg('')
    try {
      await importBackup(file)
      setConfirmImport(null)
      setMsg('Respaldo importado ✓ tu binder quedó como en el archivo')
    } catch (e) {
      setConfirmImport(null)
      setError(e instanceof Error ? e.message : 'No se pudo importar el respaldo')
    }
  }

  const recording = progress !== null

  return (
    <Sheet title="Compartir y respaldo" onClose={() => !recording && onClose()}>
      <div className="flex flex-col gap-4">
        <Section title="Video del recorrido">
          <p className="text-sm text-mute">
            Portada → cada hoja con el giro de página{soundOn ? ' y su sonido' : ''} → portada. Ideal para un
            reel.
          </p>
          <div className="flex gap-2">
            {(
              [
                ['vertical', 'Vertical 9:16'],
                ['horizontal', 'Horizontal 16:9'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                aria-pressed={format === id}
                disabled={recording}
                onClick={() => setFormat(id)}
                className={`rounded-full border px-3 py-1 text-sm ${
                  format === id ? 'border-ink font-semibold' : 'border-line text-mute'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            onClick={() => void makeVideo()}
            disabled={recording}
            className="rounded-full bg-rosa px-4 py-2.5 text-sm font-semibold text-rosa-ink disabled:opacity-60"
          >
            {recording ? 'Creando el video…' : video ? 'Crear otro video' : 'Crear video'}
          </button>
          {progress && (
            <div>
              <div className="h-2 overflow-hidden rounded-full bg-line/70">
                <div className="h-full bg-rosa transition-[width]" style={{ width: `${progress.pct}%` }} />
              </div>
              <p className="mt-1 text-xs text-mute">{progress.label}</p>
            </div>
          )}
          {video && (
            <div className="flex flex-col items-center gap-2">
              <video
                src={video.url}
                controls
                playsInline
                className="max-h-[40dvh] rounded-xl bg-black"
                style={{ aspectRatio: format === 'vertical' ? '9 / 16' : '16 / 9' }}
              />
              <a
                href={video.url}
                download={`${slug(title)}-recorrido.${video.ext}`}
                className="rounded-full border border-line px-4 py-1.5 text-sm font-semibold"
              >
                Descargar video
              </a>
            </div>
          )}
        </Section>

        <Section title="Imagen">
          <button
            onClick={() => void saveImage()}
            disabled={recording}
            className="rounded-full border border-line px-4 py-2 text-sm font-semibold"
          >
            Guardar lo que ves como imagen
          </button>
        </Section>

        <Section title="Respaldo">
          <p className="text-sm text-mute">
            Tu binder vive en este dispositivo. Guarda un respaldo de vez en cuando; con ese archivo puedes
            recuperarlo o llevarlo a otro dispositivo.
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => void backup()}
              disabled={recording}
              className="flex-1 rounded-full border border-line px-4 py-2 text-sm font-semibold"
            >
              Exportar
            </button>
            <button
              onClick={() => fileInput.current?.click()}
              disabled={recording}
              className="flex-1 rounded-full border border-line px-4 py-2 text-sm font-semibold"
            >
              Importar
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) setConfirmImport(f)
                e.target.value = ''
              }}
            />
          </div>
          {confirmImport && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <p className="mb-2">
                Importar reemplaza todo tu binder actual por el de <b>{confirmImport.name}</b>. Esto no se puede
                deshacer.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => void restore(confirmImport)}
                  className="rounded-full bg-red-600 px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Sí, reemplazar
                </button>
                <button
                  onClick={() => setConfirmImport(null)}
                  className="rounded-full border border-red-200 px-4 py-1.5 text-xs"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </Section>

        {msg && <p className="text-sm text-green-700">{msg}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Sheet>
  )
}
