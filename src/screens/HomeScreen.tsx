import type { Binder } from '../db'
import { Cover } from '../components/Cover'
import { SaveIndicator } from '../components/SaveIndicator'

interface Props {
  binder: Binder
  onOpen: () => void
  onEditCover: () => void
}

export function HomeScreen({ binder, onOpen, onEditCover }: Props) {
  return (
    <main className="mx-auto flex h-full max-w-xl flex-col px-4 pt-3 pb-5">
      <div className="flex items-center justify-between">
        <SaveIndicator />
      </div>

      {/* El binder es el protagonista: ocupa casi todo el alto disponible */}
      <div className="flex flex-1 items-center justify-center">
        <Cover
          webgl
          title={binder.title}
          color={binder.coverColor}
          material={binder.coverMaterial}
          model={binder.coverModel}
          className={
            binder.coverModel === 'osito' || binder.coverModel === 'perrito'
              ? 'w-[min(84vw,28rem,calc((100dvh_-_14rem)/1.17))]'
              : 'w-[min(84vw,24rem,calc((100dvh_-_14rem)/1.4))]'
          }
        />
      </div>

      {/* Botones cómodos de tocar y claros: se entiende que se puede personalizar */}
      <div className="mx-auto flex w-full max-w-sm items-center gap-3">
        <button
          onClick={onEditCover}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-base font-semibold shadow-sm"
        >
          <span aria-hidden>🎨</span> Personalizar
        </button>
        <button
          onClick={onOpen}
          className="h-12 flex-1 rounded-full bg-rosa px-4 text-base font-semibold text-rosa-ink shadow-sm"
        >
          Abrir
        </button>
      </div>
    </main>
  )
}
