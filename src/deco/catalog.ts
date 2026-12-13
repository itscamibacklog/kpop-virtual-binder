import manifest from './manifest.json'

export interface DecoItem {
  id: string
  category: string
  w: number
  h: number
}

export interface DecoStyle {
  slug: string
  name: string
  items: DecoItem[]
}

/** Los 3 estilos de adornos (generado desde los PNG de public/deco). */
export const DECO_STYLES = manifest as unknown as DecoStyle[]

/** Orden en que se muestran las categorías dentro de cada estilo. */
const CATEGORY_ORDER = [
  'Lazos y cintas',
  'Botones',
  'Estrellas',
  'Flores y corazones',
  'Dulces y comida',
  'Sellos',
  'Marcos y etiquetas',
  'Telas y papeles',
  'Letras',
  'Objetos y personajes',
]

export function categoriesOf(style: DecoStyle): string[] {
  const present = new Set(style.items.map((i) => i.category))
  return CATEGORY_ORDER.filter((c) => present.has(c))
}

export const decoKey = (slug: string, id: string) => `${slug}/${id}`
export const decoUrl = (key: string) => `/deco/${key}.png`
export function decoThumb(key: string) {
  const [slug, id] = key.split('/')
  return `/deco/${slug}/t/${id}.png`
}

const index = new Map<string, DecoItem>()
for (const s of DECO_STYLES) for (const i of s.items) index.set(decoKey(s.slug, i.id), i)

/** Proporción alto/ancho del adorno (para dibujarlo sin deformarlo). */
export function decoAspect(key: string): number {
  const i = index.get(key)
  return i ? i.h / i.w : 1
}
