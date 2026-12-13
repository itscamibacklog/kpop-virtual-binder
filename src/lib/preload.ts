// Precarga y decodifica imágenes antes de mostrarlas: así, al pasar de hoja, las cards y los adornos
// ya están listos y no "aparecen" tarde ni se ve un instante la hoja anterior.
// Se guarda una referencia a cada Image para que el navegador no descarte la imagen ya decodificada.
const done = new Map<string, HTMLImageElement>()
const pending = new Map<string, Promise<void>>()

export const isPreloaded = (url: string) => done.has(url)

export function preloadImage(url: string): Promise<void> {
  if (done.has(url)) return Promise.resolve()
  const running = pending.get(url)
  if (running) return running
  const p = new Promise<void>((resolve) => {
    const img = new Image()
    img.decoding = 'sync'
    img.src = url
    const finish = () => {
      done.set(url, img)
      pending.delete(url)
      resolve()
    }
    // Si falla (o tarda demasiado) no se bloquea el giro: se muestra igual.
    img.decode().then(finish, finish)
  })
  pending.set(url, p)
  return p
}

export function preloadImages(urls: string[]): Promise<void> {
  return Promise.all(urls.map(preloadImage)).then(() => undefined)
}
