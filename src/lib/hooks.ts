import { useEffect, useLayoutEffect, useState } from 'react'

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    mq.addEventListener('change', onChange)
    onChange()
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}

/**
 * Calcula el tamaño de cada hoja para que `cols` hojas quepan en el contenedor,
 * manteniendo la proporción ancho/alto `ratio`. Recibe el elemento (no una ref) para
 * volver a medir cuando el contenedor aparece en pantalla.
 */
export function useFit(el: HTMLElement | null, cols: number, ratio: number, shrink = 1) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      // `shrink` deja aire arriba y abajo (inclinación 3D, grosor y sombra del libro) para que no invada los
      // botones; a lo ancho solo queda un pequeño margen.
      const w = Math.min((r.width / cols) * 0.96, r.height * ratio * shrink)
      setSize({ w: Math.max(0, Math.floor(w)), h: Math.max(0, Math.floor(w / ratio)) })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [el, cols, ratio, shrink])
  return size
}
