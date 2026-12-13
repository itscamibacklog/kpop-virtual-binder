import { acceptNotice } from '../db'

/** Aviso inicial: se muestra una sola vez, antes de crear el binder. */
export function Notice() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="notice-title"
        className="w-full max-w-sm rounded-2xl border-2 border-ink bg-white p-5 shadow-xl"
      >
        <h2 id="notice-title" className="mb-3 text-center text-lg font-bold">
          Antes de empezar
        </h2>
        <p className="mb-3 text-sm text-mute">
          Virtual Binder es una herramienta personal para organizar tus photocards. No alojamos ni
          distribuimos imágenes de artistas. Lo que subes se guarda solo en tu dispositivo y tú eres
          responsable de usar imágenes que tengas derecho a usar. No estamos afiliados a ningún
          artista, agencia ni sello discográfico.
        </p>
        <p className="mb-4 text-sm text-mute">
          Tu binder vive en este dispositivo. Haz un respaldo de vez en cuando y agrega la app a tu
          pantalla de inicio para que no se pierda.
        </p>
        <button
          onClick={() => void acceptNotice()}
          className="w-full rounded-full bg-rosa px-4 py-2.5 font-semibold text-rosa-ink"
        >
          Entendido
        </button>
      </div>
    </div>
  )
}
