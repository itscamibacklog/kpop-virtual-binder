import {
  Component,
  lazy,
  Suspense,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react'
import type { CoverMaterial, CoverModel } from '../db'
import { DEFAULT_TITLE } from '../lib/title'
import { Sparkles } from './Sparkles'

const dataUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`

// Grano fino de cuero sintético (ruido casi imperceptible).
const GRAIN = dataUrl(
  "<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .09 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>",
)

/**
 * Pelo del peluche: muestra de pelo liso de la foto del osito (public/textures/peluche.jpg),
 * en gris, sin luz de fondo y con los bordes mezclados para que repita sin costuras.
 * Se multiplica sobre el color elegido, así toma cualquier color y conserva las hebras.
 */
const FUR_PHOTO = 'url("/textures/peluche.jpg")'

/** Convierte #rrggbb a HSL y devuelve un color con el brillo ajustado. */
function tone(hex: string, lightness: number, minSaturation = 0): string {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  const l = (max + min) / 2
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  return `hsl(${Math.round(h)} ${Math.round(Math.max(s, minSaturation) * 100)}% ${Math.round(lightness * 100)}%)`
}

/** Versión más oscura y cálida del color, para las orejas y patas del perrito. */
function caramel(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  const l = (max + min) / 2
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  return `hsl(${Math.round(h)} ${Math.round(Math.min(0.55, s * 0.9 + 0.05) * 100)}% ${Math.round(Math.max(0.4, l - 0.27) * 100)}%)`
}

type Layer = { image: string; size: string; blend: string }

function surfaceOf(color: string, layers: Layer[], plush: boolean): CSSProperties {
  return {
    backgroundColor: color,
    backgroundImage: layers.map((l) => l.image).join(', '),
    backgroundSize: layers.map((l) => l.size).join(', '),
    backgroundBlendMode: layers.map((l) => l.blend).join(', '),
    backgroundPosition: plush ? 'center' : undefined,
  }
}

// ---------- Osito: medidas en un lienzo de 600 x 700 (proporción 6:7) ----------
const VB_W = 600
const VB_H = 700
const AXIS = 315 // eje central de la carita

/** Posiciona un elemento por su centro y tamaño en el lienzo del osito. */
function box(cx: number, cy: number, w: number, h: number): CSSProperties {
  return {
    position: 'absolute',
    left: `${((cx - w / 2) / VB_W) * 100}%`,
    top: `${((cy - h / 2) / VB_H) * 100}%`,
    width: `${(w / VB_W) * 100}%`,
    height: `${(h / VB_H) * 100}%`,
  }
}

const BROWN = '#4d2c20'
const DARK = '#2a1a14'
const CREAM = '#fbf5ef'
const BLUSH = '#f2a9a5'
const BLUSH_MARK = '#e68585'
const STITCH_LIGHT = 'rgba(255,255,255,.6)'

/** Bordado de la carita, orejas y patitas (por encima del peluche). */
function BearEmbroidery() {
  return (
    <svg
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ transform: 'translateZ(10px)', filter: 'drop-shadow(0 1.5px 1px rgba(40,20,20,.32))' }}
      aria-hidden
    >
      {/* Interior de las orejas */}
      {[-1, 1].map((s) => (
        <g key={`ear${s}`} transform={`rotate(${s * 14} ${AXIS + s * 141} 130)`}>
          <ellipse cx={AXIS + s * 141} cy={130} rx={48} ry={38} fill={BROWN} />
          <ellipse
            cx={AXIS + s * 141}
            cy={130}
            rx={43}
            ry={33}
            fill="none"
            stroke="rgba(255,255,255,.18)"
            strokeDasharray="3 3"
          />
        </g>
      ))}

      {/* Mejillas con sus dos rayitas */}
      {[-1, 1].map((s) => {
        const cx = AXIS + s * 135
        return (
          <g key={`cheek${s}`}>
            <ellipse cx={cx} cy={408} rx={49} ry={41} fill={BLUSH} />
            <ellipse
              cx={cx}
              cy={408}
              rx={44}
              ry={36}
              fill="none"
              stroke={STITCH_LIGHT}
              strokeDasharray="3 3"
            />
            <path
              d={`M${cx - 10} 396 l-3 18 M${cx + 8} 396 l-3 18`}
              stroke={BLUSH_MARK}
              strokeWidth={5}
              strokeLinecap="round"
              fill="none"
            />
          </g>
        )
      })}

      {/* Hocico */}
      <ellipse cx={AXIS} cy={380} rx={63} ry={49} fill={CREAM} />
      <ellipse
        cx={AXIS}
        cy={380}
        rx={58}
        ry={44}
        fill="none"
        stroke="rgba(200,180,165,.9)"
        strokeDasharray="3 3"
      />

      {/* Ojos */}
      {[-1, 1].map((s) => {
        const cx = AXIS + s * 78
        return (
          <g key={`eye${s}`}>
            <ellipse cx={cx} cy={320} rx={26} ry={29} fill={DARK} />
            <ellipse
              cx={cx}
              cy={320}
              rx={30}
              ry={33}
              fill="none"
              stroke="rgba(255,255,255,.22)"
              strokeDasharray="3 3"
            />
            <circle cx={cx - 6} cy={311} r={7.5} fill="#fff" />
            <circle cx={cx + 7} cy={331} r={4} fill="#fff" />
          </g>
        )
      })}

      {/* Nariz y boca */}
      <ellipse cx={AXIS} cy={354} rx={18} ry={13} fill={DARK} />
      <ellipse cx={AXIS - 5} cy={349} rx={5.5} ry={2.8} fill="rgba(255,255,255,.35)" />
      <path
        d={`M${AXIS} 366 L${AXIS} 391 M${AXIS - 25} 388 Q${AXIS - 12} 406 ${AXIS} 391 Q${AXIS + 12} 406 ${AXIS + 25} 388`}
        stroke={DARK}
        strokeWidth={5}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

      {/* Huellitas en las patas */}
      {[-1, 1].map((s) => {
        const cx = AXIS + s * 140
        return (
          <g key={`paw${s}`} fill={BROWN}>
            <ellipse cx={cx} cy={606} rx={37} ry={27} />
            <ellipse cx={cx - 47} cy={571} rx={11} ry={14} transform={`rotate(-18 ${cx - 47} 571)`} />
            <ellipse cx={cx - 17} cy={548} rx={12} ry={15} transform={`rotate(-6 ${cx - 17} 548)`} />
            <ellipse cx={cx + 17} cy={548} rx={12} ry={15} transform={`rotate(6 ${cx + 17} 548)`} />
            <ellipse cx={cx + 47} cy={571} rx={11} ry={14} transform={`rotate(18 ${cx + 47} 571)`} />
          </g>
        )
      })}
    </svg>
  )
}

const PUP_BROWN = '#3b1c16'
const PUP_PAW = '#6b3420'
const TONGUE = '#f2a1a1'

/** Carita bordada del perrito: ojos con brillo, nariz, boquita con lengua, mejillas y huellitas. */
function DogEmbroidery() {
  const A = AXIS
  return (
    <svg
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      className="pointer-events-none absolute inset-0 h-full w-full"
      style={{ transform: 'translateZ(10px)', filter: 'drop-shadow(0 1.5px 1px rgba(40,20,20,.32))' }}
      aria-hidden
    >
      {/* Mejillas con sus dos rayitas */}
      {[-1, 1].map((s) => {
        const cx = A + s * 142
        return (
          <g key={`cheek${s}`}>
            <ellipse cx={cx} cy={336} rx={52} ry={42} fill={BLUSH} />
            <ellipse cx={cx} cy={336} rx={47} ry={37} fill="none" stroke={STITCH_LIGHT} strokeDasharray="3 3" />
            <path
              d={`M${cx - 10} 324 l-3 19 M${cx + 8} 324 l-3 19`}
              stroke={BLUSH_MARK}
              strokeWidth={5}
              strokeLinecap="round"
              fill="none"
            />
          </g>
        )
      })}

      {/* Ojos: aro bordado oscuro, centro café y dos brillos */}
      {[-1, 1].map((s) => {
        const cx = A + s * 87
        return (
          <g key={`eye${s}`}>
            <ellipse cx={cx} cy={296} rx={28} ry={31} fill="#2c120d" />
            <ellipse cx={cx} cy={296} rx={22} ry={25} fill="#4d2419" />
            <ellipse cx={cx - 8} cy={286} rx={8.5} ry={9.5} fill="#fff" />
            <circle cx={cx + 8} cy={308} r={4.5} fill="#fff" />
          </g>
        )
      })}

      {/* Nariz: óvalo ancho con un brillo suave */}
      <ellipse cx={A} cy={313} rx={24} ry={15} fill={PUP_BROWN} />
      <ellipse cx={A - 7} cy={307} rx={8} ry={3.2} fill="rgba(255,255,255,.28)" />

      {/* Boquita abierta: labio en forma de "w" y lengua rosa */}
      <path
        d={`M${A - 44} 337 Q${A - 40} 352 ${A - 22} 352 Q${A - 6} 352 ${A} 341 Q${A + 6} 352 ${A + 22} 352 Q${A + 40} 352 ${A + 44} 337 Q${A + 48} 385 ${A} 391 Q${A - 48} 385 ${A - 44} 337 Z`}
        fill={TONGUE}
        stroke={PUP_BROWN}
        strokeWidth={5.5}
        strokeLinejoin="round"
      />
      {/* Hendidura de la lengua y sombra bajo el labio */}
      <path d={`M${A} 358 L${A} 380`} stroke="rgba(190,90,90,.6)" strokeWidth={3} strokeLinecap="round" />
      <path
        d={`M${A - 36} 356 Q${A} 366 ${A + 36} 356`}
        stroke="rgba(150,60,60,.28)"
        strokeWidth={5}
        strokeLinecap="round"
        fill="none"
      />

      {/* Huellitas en las patas */}
      {[-1, 1].map((s) => {
        const cx = A + s * 140
        return (
          <g key={`paw${s}`} fill={PUP_PAW}>
            <ellipse cx={cx} cy={612} rx={38} ry={28} />
            <ellipse cx={cx - 48} cy={575} rx={11} ry={14} transform={`rotate(-18 ${cx - 48} 575)`} />
            <ellipse cx={cx - 17} cy={552} rx={12} ry={15} transform={`rotate(-6 ${cx - 17} 552)`} />
            <ellipse cx={cx + 17} cy={552} rx={12} ry={15} transform={`rotate(6 ${cx + 17} 552)`} />
            <ellipse cx={cx + 48} cy={575} rx={11} ry={14} transform={`rotate(18 ${cx + 48} 575)`} />
          </g>
        )
      })}
    </svg>
  )
}

interface Props {
  title: string
  color: string
  /** Ya no se elige: se ignora (el modelo decide el material). Queda por compatibilidad con binders viejos. */
  material?: CoverMaterial
  model?: CoverModel
  subtitle?: string
  /** La parte de atrás del binder: solo el material liso, con el lomo del otro lado (sin título ni dibujo). */
  back?: boolean
  /** Controla el ancho (el alto sale de la proporción: 5:7 el clásico, 6:7 el osito). */
  className?: string
}

const MAX_TILT = 14

const Cover3D = lazy(() => import('./Cover3D'))

/** Si la carga de la portada 3D falla (sin WebGL, sin conexión), se muestra la portada en CSS. */
class Guard extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/**
 * Portada del binder. Con `webgl`, el osito se dibuja en 3D real (Three.js, carga aparte);
 * en cualquier otro caso, o si algo falla, se usa la portada en CSS.
 */
export function Cover(props: Props & { webgl?: boolean }) {
  if (props.back) return <CoverBody {...props} />
  // El nombre va arriba del binder, en una nubecita, y no sobre la portada.
  return (
    <div className={`flex flex-col items-center gap-3 ${props.className ?? ''}`}>
      <TitleCloud title={props.title} />
      <CoverBody {...props} className="w-full" />
    </div>
  )
}

/** Nombre del binder en una nube blanca con borde festoneado, costurita rosa. */
export function TitleCloud({ title }: { title: string }) {
  return (
    <div className="relative w-max max-w-[90vw] px-2 pt-2" style={{ filter: 'drop-shadow(0 3px 6px rgba(138,61,95,.18))' }}>
      <div
        className="rounded-full border-[7px] border-transparent"
        style={{
          background:
            'linear-gradient(#fffafc,#fffafc) padding-box, radial-gradient(circle, #fffafc 62%, transparent 64%) border-box 0 0 / 13px 13px',
        }}
      >
        <div className="rounded-full border-[1.5px] border-dashed border-[#eba3c0] px-6 py-1.5">
          <h1 className="truncate text-center text-xl leading-tight font-extrabold tracking-wide text-[#8a3d5f]">
            {title || DEFAULT_TITLE}
          </h1>
        </div>
      </div>
    </div>
  )
}

function CoverBody(props: Props & { webgl?: boolean }) {
  const { webgl = false, ...css } = props
  const [failed, setFailed] = useState(false)
  const flat = <CoverCss {...css} />
  const model = css.model ?? 'clasico'
  if (!webgl || failed || css.back) return flat
  return (
    <div className={`relative pb-9 ${css.className ?? ''}`} style={{ containerType: 'inline-size' }}>
      <div className="relative" style={{ aspectRatio: model === 'clasico' ? '5 / 7' : '6 / 7' }}>
        {/* Sombra suave bajo el binder */}
        <div className="absolute inset-x-[14%] -bottom-5 h-6 rounded-[50%] bg-black/20 blur-md" />
        <Guard fallback={flat}>
          <Suspense fallback={<div className="absolute inset-0 animate-pulse rounded-3xl bg-black/5" />}>
            <Cover3D
              key={model}
              model={model}
              color={css.color}
              onFail={() => setFailed(true)}
            />
          </Suspense>
        </Guard>
        {/* Brillitos sutiles sobre la portada */}
        <Sparkles seed={model.length * 31} width={340} stars={7} dots={14} sheen={false} className="inset-[5%] rounded-3xl" />
      </div>
    </div>
  )
}

function CoverCss({
  color,
  model = 'clasico',
  back = false,
  className = '',
}: Props) {
  const tiltRef = useRef<HTMLDivElement>(null)
  const bear = model === 'osito'
  const dog = model === 'perrito'
  const animal = bear || dog
  // Solo hay tres portadas: el clásico es siempre de cuero; el osito y el perrito, de peluche.
  const plush = animal

  const ribbon = tone(color, 0.66, 0.4)
  const ribbonLight = tone(color, 0.76, 0.4)
  const ribbonDark = tone(color, 0.54, 0.4)

  function onMove(e: PointerEvent<HTMLDivElement>) {
    const el = tiltRef.current
    if (!el) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width - 0.5
    const py = (e.clientY - rect.top) / rect.height - 0.5
    el.style.setProperty('--ry', `${px * MAX_TILT * 2}deg`)
    el.style.setProperty('--rx', `${-py * MAX_TILT * 2}deg`)
    el.style.setProperty('--gx', `${(px + 0.5) * 100}%`)
    el.style.setProperty('--gy', `${(py + 0.5) * 100}%`)
    el.dataset.active = 'true'
  }

  function onLeave() {
    const el = tiltRef.current
    if (!el) return
    el.style.setProperty('--ry', '0deg')
    el.style.setProperty('--rx', '0deg')
    el.style.setProperty('--gx', '30%')
    el.style.setProperty('--gy', '20%')
    el.dataset.active = 'false'
  }

  // Cada capa va junto a su tamaño y su modo de mezcla, así nunca se desalinean.
  // La primera es la de más arriba; la foto de pelo va al fondo, mezclada con el color.
  const FULL = '100% 100%'
  const layers: Layer[] = []
  if (plush) {
    layers.push(
      { image: 'radial-gradient(ellipse at 30% 20%, rgba(255,255,255,.30), rgba(255,255,255,0) 60%)', size: FULL, blend: 'normal' },
      { image: 'linear-gradient(135deg, rgba(255,255,255,.10), rgba(0,0,0,.07))', size: FULL, blend: 'normal' },
    )
    layers.push({ image: FUR_PHOTO, size: '60% auto', blend: 'multiply' })
  } else {
    layers.push(
      {
        image:
          'linear-gradient(135deg, rgba(255,255,255,.38) 0%, rgba(255,255,255,.06) 42%, rgba(0,0,0,.08) 100%)',
        size: FULL,
        blend: 'normal',
      },
      // El grano se puede apagar con --grain (al fotografiar la portada, el filtro SVG sale negro).
      { image: `var(--grain, ${GRAIN})`, size: '140px 140px', blend: 'normal' },
    )
  }
  const surface = surfaceOf(color, layers, plush)
  // Parches de orejas y patas: mismo peluche. Osito: un poco más claro. Perrito: color caramelo.
  const patch = dog
    ? surfaceOf(caramel(color), layers, true)
    : surfaceOf(
        color,
        [
          { image: 'linear-gradient(rgba(255,255,255,.20), rgba(255,255,255,.20))', size: FULL, blend: 'normal' },
          ...layers,
        ],
        true,
      )
  const patches: { pos: CSSProperties; rot?: string }[] = bear
    ? [
        { pos: box(AXIS - 141, 138, 205, 190) },
        { pos: box(AXIS + 141, 138, 205, 190) },
        { pos: box(AXIS - 140, 575, 200, 185) },
        { pos: box(AXIS + 140, 575, 200, 185) },
      ]
    : [
        // Orejas caídas, inclinadas hacia la carita
        { pos: box(AXIS - 150, 132, 185, 230), rot: 'rotate(-32deg)' },
        { pos: box(AXIS + 150, 132, 185, 230), rot: 'rotate(32deg)' },
        { pos: box(AXIS - 140, 585, 205, 195) },
        { pos: box(AXIS + 140, 585, 205, 195) },
      ]

  const radius = plush ? '16px 28px 28px 16px' : '6px 18px 18px 6px'
  const faceShadow = plush
    ? 'inset 0 0 22px rgba(255,255,255,.5), inset -4px -7px 16px rgba(0,0,0,.14)'
    : 'inset 2px 2px 0 rgba(255,255,255,.55), inset -2px -3px 5px rgba(0,0,0,.10), 0 1px 2px rgba(0,0,0,.12)'
  const fuzzy: CSSProperties = plush ? { filter: 'url(#plush-fuzz)' } : {}
  const stitch = '1.5px dashed rgba(255,255,255,.85)'

  return (
    <div
      className={`binder-3d relative pb-9 ${animal ? '' : 'pr-[9%]'} ${className}`}
      style={{ containerType: 'inline-size' }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      onPointerCancel={onLeave}
    >
      {/* Filtro que deshilacha el contorno del peluche para que se vea esponjoso */}
      <svg width="0" height="0" className="absolute" aria-hidden>
        <filter id="plush-fuzz" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" result="n" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="5"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>

      <div className="binder-sway">
        <div
          ref={tiltRef}
          className="binder-tilt relative"
          style={{ aspectRatio: animal ? '6 / 7' : '5 / 7' }}
        >
          {/* Canto de las hojas, asoma por la derecha y abajo para dar grosor */}
          <div
            className="absolute inset-0"
            style={{
              borderRadius: radius,
              transform: 'translate3d(6px, 6px, -12px)',
              background: 'repeating-linear-gradient(90deg, #fffdfb 0 2px, #efe9e4 2px 3px)',
              boxShadow: '8px 12px 22px rgba(60,40,60,.18)',
            }}
          />

          {/* Listón marcapáginas: solo asoma su cola por debajo de las hojas */}
          <div
            className="absolute right-[26%] w-[11%] min-w-5"
            style={{
              top: '72%',
              height: 'calc(28% + 34px)',
              transform: 'translateZ(-6px)',
              filter: 'drop-shadow(2px 3px 3px rgba(0,0,0,.28))',
            }}
          >
            <div
              className="h-full w-full"
              style={{
                clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 12px), 0 100%)',
                background: `linear-gradient(90deg, ${ribbonDark} 0%, ${ribbon} 18%, ${ribbonLight} 48%, ${ribbon} 80%, ${ribbonDark} 100%)`,
              }}
            >
              <div className="absolute inset-y-0 left-[18%] border-l border-dashed border-white/60" />
              <div className="absolute inset-y-0 right-[18%] border-l border-dashed border-white/60" />
            </div>
          </div>

          {/* Tapa */}
          <div className="absolute inset-0" style={back ? { ...fuzzy, transform: 'scaleX(-1)' } : fuzzy}>
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ ...surface, borderRadius: radius, boxShadow: faceShadow }}
            >
              {/* Lomo con pliegue */}
              <div
                className="absolute inset-y-0 left-0 w-[7%]"
                style={{
                  background: plush
                    ? 'linear-gradient(90deg, rgba(255,255,255,.18), rgba(0,0,0,.12) 60%, rgba(255,255,255,.12))'
                    : 'linear-gradient(90deg, rgba(255,255,255,.30), rgba(0,0,0,.10) 55%, rgba(255,255,255,.22) 82%, rgba(0,0,0,.07))',
                  borderRight: plush ? undefined : '1px solid rgba(0,0,0,.08)',
                }}
              />
              {/* Costura punteada (solo en cuero) */}
              {!plush && (
                <div
                  className="pointer-events-none absolute top-[7px] right-[7px] bottom-[7px] left-[10%]"
                  style={{
                    border: stitch,
                    borderRadius: '3px 12px 12px 3px',
                    filter: 'drop-shadow(0 1px 0 rgba(0,0,0,.12))',
                  }}
                />
              )}
              {/* Brillo suave que sigue al puntero */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background: `radial-gradient(circle at var(--gx, 30%) var(--gy, 20%), rgba(255,255,255,${plush ? 0.3 : 0.45}), rgba(255,255,255,0) 55%)`,
                }}
              />
            </div>
          </div>

          {back ? null : animal ? (
            <>
              {/* Orejas y patas: parches de peluche con relieve */}
              {patches.map((pt, i) => (
                <div
                  key={i}
                  style={{
                    ...pt.pos,
                    transform: `${pt.rot ?? ''} translateZ(5px)`,
                    filter: 'drop-shadow(0 4px 5px rgba(60,30,40,.28))',
                  }}
                >
                  <div className="h-full w-full" style={{ filter: 'url(#plush-fuzz)' }}>
                    <div
                      className="h-full w-full"
                      style={{
                        ...patch,
                        borderRadius: '50%',
                        boxShadow:
                          'inset 0 0 16px rgba(255,255,255,.55), inset -3px -5px 12px rgba(0,0,0,.10)',
                      }}
                    />
                  </div>
                </div>
              ))}

              {bear ? <BearEmbroidery /> : <DogEmbroidery />}
            </>
          ) : (
            <>
              {/* Correa de cierre en el borde derecho */}
              <div
                className="absolute"
                style={{
                  top: '44%',
                  height: '12%',
                  left: '82%',
                  right: '-9%',
                  transform: 'translateZ(8px)',
                  filter: 'drop-shadow(2px 3px 3px rgba(0,0,0,.25))',
                }}
              >
                <div className="h-full w-full" style={fuzzy}>
                  <div
                    className="relative h-full w-full"
                    style={{
                      ...surface,
                      borderRadius: '999px 4px 4px 999px',
                      boxShadow: plush
                        ? 'inset 0 0 10px rgba(255,255,255,.5), inset -1px -2px 6px rgba(0,0,0,.12)'
                        : 'inset 1.5px 1.5px 0 rgba(255,255,255,.6), inset -1px -2px 3px rgba(0,0,0,.10)',
                    }}
                  >
                    {!plush && (
                      <div
                        className="absolute inset-[4px]"
                        style={{ border: stitch, borderRadius: '999px 2px 2px 999px' }}
                      />
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
