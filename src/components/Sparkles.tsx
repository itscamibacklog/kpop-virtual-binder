import { useMemo } from 'react'

/** Número pseudoaleatorio estable a partir de una semilla: cada hoja tiene siempre sus mismos brillitos. */
function seeded(seed: number) {
  let t = (seed * 2654435761) >>> 0 || 1
  return () => {
    t ^= t << 13
    t ^= t >>> 17
    t ^= t << 5
    return ((t >>> 0) % 10000) / 10000
  }
}

// Destello fino: rayos largos y delgados (el vertical más largo), como un brillo de cámara.
const STAR =
  'M12 0 C12.18 10.2 13.2 11.82 20 12 C13.2 12.18 12.18 13.8 12 24 C11.82 13.8 10.8 12.18 4 12 C10.8 11.82 11.82 10.2 12 0 Z'

/**
 * Brillitos de la hoja: un reflejo tornasol que cruza despacio (como la funda plástica de un binder) y
 * estrellitas y puntitos de glitter que titilan a destiempo. Encima de todo, sin bloquear toques.
 */
export function Sparkles({
  seed,
  width,
  stars: starCount = 16,
  dots: dotCount = 26,
  sheen = true,
  className = 'inset-0 rounded-xl',
}: {
  seed: number
  width: number
  stars?: number
  dots?: number
  /** Reflejo tornasol que cruza (las hojas sí; la portada no lo necesita). */
  sheen?: boolean
  /** Posición y forma del área con brillitos. */
  className?: string
}) {
  const { stars, dots, delay } = useMemo(() => {
    const r = seeded(seed + 7)
    // Medio desordenados: algunos sueltos y otros en grupitos de 2 o 3, de tamaños y giros distintos,
    // encima de todo (fotos, caritas, adornos).
    const stars: { x: number; y: number; s: number; d: number; t: number; rot: number }[] = []
    while (stars.length < starCount) {
      const cx = 3 + r() * 94
      const cy = 3 + r() * 94
      const group = r() < 0.45 ? 1 + Math.floor(r() * 2) : 0
      for (let g = 0; g <= group && stars.length < starCount; g++) {
        stars.push({
          x: g ? cx + (r() - 0.5) * 12 : cx,
          y: g ? cy + (r() - 0.5) * 9 : cy,
          s: g ? 0.035 + r() * 0.035 : 0.05 + r() * 0.07, // relativo al ancho de la hoja
          d: r() * 5,
          t: 2.4 + r() * 2.6,
          rot: (r() - 0.5) * 30,
        })
      }
    }
    const dots = Array.from({ length: dotCount }, () => ({
      x: r() * 100,
      y: r() * 100,
      s: 1.5 + r() * 2,
      d: r() * 4,
      t: 1.6 + r() * 2.2,
    }))
    return { stars, dots, delay: r() * 6 }
  }, [seed, starCount, dotCount])

  return (
    <div className={`sparkles pointer-events-none absolute overflow-hidden ${className}`} aria-hidden>
      {sheen && <div className="sparkle-sheen" style={{ animationDelay: `${-delay}s` }} />}
      {dots.map((p, i) => (
        <span
          key={`d${i}`}
          className="sparkle-dot"
          style={{
            left: `${p.x}%`,
            top: `${p.y}%`,
            width: p.s,
            height: p.s,
            animationDelay: `${-p.d}s`,
            animationDuration: `${p.t}s`,
          }}
        />
      ))}
      {stars.map((p, i) => {
        const px = Math.max(10, p.s * width)
        return (
          <svg
            key={`s${i}`}
            viewBox="0 0 24 24"
            className="sparkle-star"
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              width: px,
              height: px,
              marginLeft: -px / 2,
              marginTop: -px / 2,
              animationDelay: `${-p.d}s`,
              animationDuration: `${p.t}s`,
              rotate: `${p.rot}deg`,
            }}
          >
            <path d={STAR} />
          </svg>
        )
      })}
    </div>
  )
}
