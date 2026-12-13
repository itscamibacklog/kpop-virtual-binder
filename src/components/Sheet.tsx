import { useEffect, type ReactNode } from 'react'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  /** Sin fondo oscuro y pegada abajo: deja tocar y mover lo que hay detrás (para decorar). */
  modeless?: boolean
}

/** Ventana que sube desde abajo en el celular y se centra en pantallas grandes. */
export function Sheet({ title, onClose, children, modeless = false }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className={`fixed inset-0 z-40 flex justify-center ${
        modeless ? 'pointer-events-none items-end' : 'items-end sm:items-center'
      }`}
    >
      {!modeless && <div className="absolute inset-0 bg-ink/30" onClick={onClose} />}
      <div
        role="dialog"
        aria-modal={!modeless}
        aria-label={title}
        className={`relative flex w-full max-w-lg flex-col bg-white p-4 shadow-2xl ${
          modeless
            ? 'pointer-events-auto max-h-[46dvh] rounded-t-3xl'
            : 'max-h-[90dvh] rounded-t-3xl sm:rounded-3xl'
        }`}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 items-center justify-center rounded-full text-mute hover:bg-line/60"
          >
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  )
}
