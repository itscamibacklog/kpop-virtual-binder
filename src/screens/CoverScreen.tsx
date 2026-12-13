import { useEffect, useState } from 'react'
import { createBinder, updateCover, type Binder, type CoverMaterial, type CoverModel } from '../db'
import { Cover } from '../components/Cover'
import { SaveIndicator } from '../components/SaveIndicator'

// Pasteles con cuerpo, para que el material se note (el primero, rosa, es el predeterminado).
// El último, crema, es el color del perrito de referencia.
const CREMA = '#f6ecd5'
const COLORS = ['#f4c6d7', '#bfd8f1', '#c8e6d1', '#f8e4ab', '#d8cbee', '#e3e1e7', CREMA]
const MODELS: { id: CoverModel; label: string }[] = [
  { id: 'clasico', label: 'Clásico' },
  { id: 'osito', label: 'Osito 🐻' },
  { id: 'perrito', label: 'Perrito 🐶' },
]

interface Props {
  /** Si existe, se edita la portada con autoguardado. Si no, es el paso de crear. */
  binder?: Binder
  onBack?: () => void
}

export function CoverScreen({ binder, onBack }: Props) {
  const editing = !!binder
  const [title, setTitle] = useState(binder?.title ?? '')
  const [color, setColor] = useState(binder?.coverColor ?? COLORS[0])
  // Al crear un binder nuevo, la portada por defecto es el osito rosa.
  // Un binder guardado antes de que existieran los modelos se trata como clásico.
  const [model, setModel] = useState<CoverModel>(binder ? (binder.coverModel ?? 'clasico') : 'osito')
  // Solo hay tres portadas: clásico (cuero), osito y perrito (peluche). El material sale del modelo.
  const material: CoverMaterial = model === 'clasico' ? 'cuero' : 'peluche'

  function chooseModel(next: CoverModel) {
    setModel(next)
    // El perrito de referencia es color crema; se puede cambiar después.
    if (next === 'perrito') setColor(CREMA)
  }

  // Autoguardado al editar la portada: sin botón de guardar.
  useEffect(() => {
    if (!binder) return
    const changed =
      title.trim() !== binder.title ||
      color !== binder.coverColor ||
      material !== binder.coverMaterial ||
      model !== (binder.coverModel ?? 'clasico')
    if (!changed) return
    const t = setTimeout(
      () =>
        void updateCover({
          title: title.trim(),
          coverColor: color,
          coverMaterial: material,
          coverModel: model,
        }),
      300,
    )
    return () => clearTimeout(t)
  }, [title, color, material, model, binder])

  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col gap-4 p-5">
      <div className="flex min-h-5 items-center justify-between text-xs text-mute">
        {editing ? (
          <button onClick={onBack} className="text-sm text-ink">
            ← Volver
          </button>
        ) : (
          <span>Paso 1 de 1</span>
        )}
        {editing ? <SaveIndicator /> : <span />}
      </div>

      <h1 className="text-center text-xl font-bold">
        {editing ? 'Personaliza tu portada' : 'Elige tu portada'}
      </h1>

      <Cover
        webgl
        title={title.trim()}
        color={color}
        material={material}
        model={model}
        className="mx-auto w-52"
      />

      <section>
        <div className="mb-2 text-xs font-semibold tracking-wide text-mute uppercase">Modelo</div>
        <div className="flex flex-wrap gap-2">
          {MODELS.map((m) => (
            <Chip
              key={m.id}
              active={m.id === model}
              onClick={() => chooseModel(m.id)}
              label={m.label}
            />
          ))}
        </div>
      </section>

      <section>
        <div className="mb-2 text-xs font-semibold tracking-wide text-mute uppercase">Color</div>
        <div className="flex flex-wrap gap-3">
          {COLORS.map((c) => (
            <button
              key={c}
              aria-label={`Color ${c}`}
              aria-pressed={c === color}
              onClick={() => setColor(c)}
              className={`h-9 w-9 rounded-full border border-line ${
                c === color ? 'outline-2 outline-offset-2 outline-ink' : ''
              }`}
              style={{ background: c }}
            />
          ))}
        </div>
      </section>
      <label className="block">
        <span className="mb-2 block text-xs font-semibold tracking-wide text-mute uppercase">
          Título
        </span>
        <input
          value={title}
          maxLength={40}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ej. Mi bias era"
          className="w-full rounded-xl border border-line bg-white px-3 py-2 outline-none focus:border-ink"
        />
      </label>

      {!editing && (
        <button
          onClick={() =>
            void createBinder({
              title: title.trim(),
              coverColor: color,
              coverMaterial: material,
              coverModel: model,
            })
          }
          className="mt-auto rounded-full bg-rosa px-4 py-3 font-semibold text-rosa-ink"
        >
          Crear mi binder
        </button>
      )}
    </main>
  )
}

function Chip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full border px-4 py-1.5 text-sm ${
        active ? 'border-ink bg-white font-semibold' : 'border-line text-mute'
      }`}
    >
      {label}
    </button>
  )
}
