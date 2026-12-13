import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * Portada del osito en 3D real (Three.js): cuerpo de peluche inflado, orejas y patitas con volumen,
 * ojos y nariz brillantes, bordado con relieve y una luz que sigue al puntero.
 * Se carga aparte (lazy) y, si el dispositivo no tiene WebGL, la pantalla usa la portada en CSS.
 */

// Medidas del diseño original (lienzo de 600 x 700) llevadas al mundo 3D: 1 px = 0.005 unidades.
const VB_W = 600
const VB_H = 700
const AXIS = 315
const U = 0.005
const BODY_W = VB_W * U
const BODY_H = VB_H * U
const BODY_D = 0.45
const FRONT = BODY_D / 2
/** Largo del pelo (capas de pelaje que salen de la superficie). */
const FUR = 0.06

/**
 * Mapa de hebras para el pelaje. Cada hebra es un puntito con su alto:
 * R = alto de la hebra, G = variación de tono, B = distancia al centro de la hebra (0 centro, 1 borde).
 * Las capas de arriba solo dejan el centro de cada hebra: así las puntas son finas y el borde se ve peludo.
 */
function hairTexture() {
  const N = 256
  const CELL = 4
  const C = N / CELL
  const cells: { x: number; y: number; h: number; tone: number }[] = []
  for (let i = 0; i < C * C; i++) {
    const cx = i % C
    const cy = Math.floor(i / C)
    cells.push({
      x: (cx + 0.2 + Math.random() * 0.6) * CELL,
      y: (cy + 0.2 + Math.random() * 0.6) * CELL,
      h: Math.random() < 0.1 ? 0 : 0.4 + 0.6 * Math.random() ** 0.6,
      tone: Math.random(),
    })
  }
  const R = 2.5
  const data = new Uint8Array(N * N * 4)
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let best = 9
      let h = 0
      let tone = 0.5
      const gx = Math.floor(x / CELL)
      const gy = Math.floor(y / CELL)
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const cx = (gx + ox + C) % C
          const cy = (gy + oy + C) % C
          const c = cells[cy * C + cx]
          let dx = Math.abs(x + 0.5 - c.x)
          let dy = Math.abs(y + 0.5 - c.y)
          dx = Math.min(dx, N - dx)
          dy = Math.min(dy, N - dy)
          const d = Math.hypot(dx, dy) / R
          if (d < best) {
            best = d
            h = c.h
            tone = c.tone
          }
        }
      }
      const o = (y * N + x) * 4
      data[o] = best < 1 ? Math.round(h * 255) : 0
      data[o + 1] = Math.round(tone * 255)
      data[o + 2] = Math.round(Math.min(1, best) * 255)
      data[o + 3] = 255
    }
  }
  const t = new THREE.DataTexture(data, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}
const X = (px: number) => (px - VB_W / 2) * U
const Y = (py: number) => (VB_H / 2 - py) * U

const BROWN = '#4d2c20'
const DARK = '#2a1a14'
const CREAM = '#fbf5ef'
const BLUSH = '#f2a9a5'
const BLUSH_MARK = '#e68585'
const TONGUE = '#f2a1a1'
const PUP_BROWN = '#3b1c16'
const PUP_PAW = '#6b3420'

function ell(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number) {
  ctx.beginPath()
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
}

/** Dibuja lo que va bordado sobre la cara: lomo, mejillas, hocico, boca y el parche con el título. */
function drawFace(
  color: HTMLCanvasElement,
  bump: HTMLCanvasElement,
  dog: boolean,
) {
  const c = color.getContext('2d')!
  const b = bump.getContext('2d')!
  for (const g of [c, b]) {
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, color.width, color.height)
  }
  b.fillStyle = '#777'
  b.fillRect(0, 0, bump.width, bump.height)
  c.setTransform(2, 0, 0, 2, 0, 0)
  b.setTransform(2, 0, 0, 2, 0, 0)

  // Lomo: un pliegue suave a la izquierda
  const spine = c.createLinearGradient(0, 0, 42, 0)
  spine.addColorStop(0, 'rgba(255,255,255,.18)')
  spine.addColorStop(0.6, 'rgba(0,0,0,.14)')
  spine.addColorStop(1, 'rgba(255,255,255,.1)')
  c.fillStyle = spine
  c.fillRect(0, 40, 42, 620)
  b.fillStyle = '#2a2a2a'
  b.fillRect(38, 40, 4, 620)

  // Mejillas con sus dos rayitas
  const cheekY = dog ? 336 : 408
  const cheekDX = dog ? 142 : 135
  const cheekRX = dog ? 52 : 49
  const cheekRY = dog ? 42 : 41
  for (const s of [-1, 1]) {
    const cx = AXIS + s * cheekDX
    c.fillStyle = BLUSH
    ell(c, cx, cheekY, cheekRX, cheekRY)
    c.fill()
    b.fillStyle = '#c8c8c8'
    ell(b, cx, cheekY, cheekRX, cheekRY)
    b.fill()
    c.setLineDash([3, 3])
    c.strokeStyle = 'rgba(255,255,255,.6)'
    c.lineWidth = 1.5
    ell(c, cx, cheekY, cheekRX - 5, cheekRY - 5)
    c.stroke()
    c.setLineDash([])
    c.strokeStyle = BLUSH_MARK
    c.lineWidth = 5
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(cx - 10, cheekY - 12)
    c.lineTo(cx - 13, cheekY + 6)
    c.moveTo(cx + 8, cheekY - 12)
    c.lineTo(cx + 5, cheekY + 6)
    c.stroke()
  }

  if (!dog) {
    // Hocico del osito
    c.fillStyle = CREAM
    ell(c, AXIS, 380, 63, 49)
    c.fill()
    b.fillStyle = '#e4e4e4'
    ell(b, AXIS, 380, 63, 49)
    b.fill()
    c.setLineDash([3, 3])
    c.strokeStyle = 'rgba(200,180,165,.9)'
    c.lineWidth = 1.5
    ell(c, AXIS, 380, 58, 44)
    c.stroke()
    c.setLineDash([])

    // Boca del osito
    for (const [g, col] of [
      [c, DARK],
      [b, '#3a3a3a'],
    ] as const) {
      g.strokeStyle = col
      g.lineWidth = 5
      g.lineCap = 'round'
      g.lineJoin = 'round'
      g.beginPath()
      g.moveTo(AXIS, 366)
      g.lineTo(AXIS, 391)
      g.moveTo(AXIS - 25, 388)
      g.quadraticCurveTo(AXIS - 12, 406, AXIS, 391)
      g.quadraticCurveTo(AXIS + 12, 406, AXIS + 25, 388)
      g.stroke()
    }
  } else {
    // Boquita abierta del perrito: labio en "w" y lengua rosa
    const A = AXIS
    const mouth = new Path2D(
      `M${A - 44} 337 Q${A - 40} 352 ${A - 22} 352 Q${A - 6} 352 ${A} 341 Q${A + 6} 352 ${A + 22} 352 Q${A + 40} 352 ${A + 44} 337 Q${A + 48} 385 ${A} 391 Q${A - 48} 385 ${A - 44} 337 Z`,
    )
    c.fillStyle = TONGUE
    c.fill(mouth)
    c.strokeStyle = PUP_BROWN
    c.lineWidth = 5.5
    c.lineJoin = 'round'
    c.stroke(mouth)
    b.fillStyle = '#d6d6d6'
    b.fill(mouth)
    b.strokeStyle = '#3a3a3a'
    b.lineWidth = 5.5
    b.lineJoin = 'round'
    b.stroke(mouth)
    c.lineCap = 'round'
    c.strokeStyle = 'rgba(190,90,90,.6)'
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(A, 358)
    c.lineTo(A, 380)
    c.stroke()
    c.strokeStyle = 'rgba(150,60,60,.28)'
    c.lineWidth = 5
    c.beginPath()
    c.moveTo(A - 36, 356)
    c.quadraticCurveTo(A, 366, A + 36, 356)
    c.stroke()
  }

}

// ------------------------------------------------------------------ binder clásico de cuero

const LW = 2.5
const LH = 3.5
const LD = 0.34
const LFRONT = LD / 2

/** Grano de cuero: piedritas suaves (bump) y una variación de tono muy leve (color). */
function leatherGrain(maxAniso: number) {
  const N = 512
  const bump = document.createElement('canvas')
  const tint = document.createElement('canvas')
  bump.width = bump.height = tint.width = tint.height = N
  const b = bump.getContext('2d')!
  const t = tint.getContext('2d')!
  b.fillStyle = '#6a6a6a'
  b.fillRect(0, 0, N, N)
  t.fillStyle = '#ffffff'
  t.fillRect(0, 0, N, N)
  // Piedritas: celdas irregulares con borde hundido
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * N
    const y = Math.random() * N
    const r = 2 + Math.random() * 4.5
    for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) {
      const g = b.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r)
      g.addColorStop(0, 'rgba(255,255,255,.55)')
      g.addColorStop(0.7, 'rgba(200,200,200,.25)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      b.fillStyle = g
      b.beginPath()
      b.arc(x + ox, y + oy, r, 0, Math.PI * 2)
      b.fill()
    }
  }
  for (let i = 0; i < 2600; i++) {
    t.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,.035)' : 'rgba(255,255,255,.05)'
    t.beginPath()
    t.arc(Math.random() * N, Math.random() * N, 1 + Math.random() * 5, 0, Math.PI * 2)
    t.fill()
  }
  const mk = (cv: HTMLCanvasElement, srgb: boolean) => {
    const tx = new THREE.CanvasTexture(cv)
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping
    tx.repeat.set(4, 5.6)
    tx.anisotropy = maxAniso
    if (srgb) tx.colorSpace = THREE.SRGBColorSpace
    return tx
  }
  return { bumpMap: mk(bump, false), map: mk(tint, true) }
}

/** Corazón centrado en el origen, de ancho ~1. */
function heartShape(s: number) {
  const h = new THREE.Shape()
  h.moveTo(0, -0.42 * s)
  h.bezierCurveTo(-0.15 * s, -0.28 * s, -0.5 * s, -0.08 * s, -0.5 * s, 0.17 * s)
  h.bezierCurveTo(-0.5 * s, 0.4 * s, -0.25 * s, 0.5 * s, 0, 0.3 * s)
  h.bezierCurveTo(0.25 * s, 0.5 * s, 0.5 * s, 0.4 * s, 0.5 * s, 0.17 * s)
  h.bezierCurveTo(0.5 * s, -0.08 * s, 0.15 * s, -0.28 * s, 0, -0.42 * s)
  return h
}

/** Costura del frente: pespunte alrededor y un corazón cosido, con el canal hundido de la aguja. */
function leatherStitches(maxAniso: number) {
  const W = 1000
  const H = 1400
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const c = cv.getContext('2d')!
  const stitchPath = (path: Path2D) => {
    c.setLineDash([])
    c.strokeStyle = 'rgba(0,0,0,.16)'
    c.lineWidth = 9
    c.stroke(path)
    c.setLineDash([16, 12])
    c.lineCap = 'round'
    c.strokeStyle = 'rgba(60,20,30,.35)'
    c.lineWidth = 6
    c.translate(0, 2)
    c.stroke(path)
    c.translate(0, -2)
    c.strokeStyle = '#fff8f3'
    c.lineWidth = 4.5
    c.stroke(path)
  }
  const m = 46
  const border = new Path2D()
  border.roundRect(m + 30, m, W - 2 * m - 30, H - 2 * m, 40)
  stitchPath(border)
  // Corazón cosido en el centro
  const heart = new Path2D()
  const cx = W / 2 + 15
  const cy = H * 0.47
  const s = 300
  heart.moveTo(cx, cy + 0.42 * s)
  heart.bezierCurveTo(cx - 0.15 * s, cy + 0.28 * s, cx - 0.5 * s, cy + 0.08 * s, cx - 0.5 * s, cy - 0.17 * s)
  heart.bezierCurveTo(cx - 0.5 * s, cy - 0.4 * s, cx - 0.25 * s, cy - 0.5 * s, cx, cy - 0.3 * s)
  heart.bezierCurveTo(cx + 0.25 * s, cy - 0.5 * s, cx + 0.5 * s, cy - 0.4 * s, cx + 0.5 * s, cy - 0.17 * s)
  heart.bezierCurveTo(cx + 0.5 * s, cy + 0.08 * s, cx + 0.15 * s, cy + 0.28 * s, cx, cy + 0.42 * s)
  stitchPath(heart)
  const tx = new THREE.CanvasTexture(cv)
  tx.colorSpace = THREE.SRGBColorSpace
  tx.anisotropy = maxAniso
  return tx
}

/** Arma el binder clásico de cuero dentro de `rig` y devuelve cómo cambiarle el color. */
function buildLeather(rig: THREE.Group, maxAniso: number) {
  const grain = leatherGrain(maxAniso)
  const leather = (shade: number) => {
    const mat = new THREE.MeshPhysicalMaterial({
      map: grain.map,
      bumpMap: grain.bumpMap,
      bumpScale: 0.8,
      roughness: 0.55,
      clearcoat: 0.3,
      clearcoatRoughness: 0.5,
      sheen: 0.25,
      sheenRoughness: 0.6,
    })
    return { mat, shade }
  }
  const mats = [leather(0.97), leather(0.86), leather(0.9)]
  const [front, spine, strap] = mats

  // Tapa con el canto redondeado
  rig.add(new THREE.Mesh(new RoundedBoxGeometry(LW, LH, LD, 6, 0.07), front.mat))
  // Hojas: se asoma el canto crema entre tapa y contratapa
  const pages = new THREE.Mesh(
    new THREE.BoxGeometry(LW - 0.12, LH - 0.1, LD * 0.62),
    new THREE.MeshStandardMaterial({ color: '#f8f2ea', roughness: 0.95 }),
  )
  pages.position.x = 0.07
  pages.scale.set(1.02, 1, 1)
  rig.add(pages)
  // Lomo abultado a la izquierda
  const sp = new THREE.Mesh(new RoundedBoxGeometry(0.2, LH + 0.02, LD + 0.05, 5, 0.09), spine.mat)
  sp.position.x = -LW / 2 + 0.07
  rig.add(sp)

  // Costuras y corazón
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(LW, LH),
    new THREE.MeshStandardMaterial({
      map: leatherStitches(maxAniso),
      transparent: true,
      roughness: 0.7,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  )
  face.position.z = LFRONT + 0.002
  rig.add(face)

  // Correa de cierre: tira de cuero que da la vuelta por el canto derecho
  const tab = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.5, 0.05, 4, 0.024), strap.mat)
  tab.position.set(LW / 2 - 0.2, 0, LFRONT + 0.03)
  rig.add(tab)
  const wrap = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.5, LD + 0.1, 4, 0.03), strap.mat)
  wrap.position.set(LW / 2 + 0.15, 0, 0)
  rig.add(wrap)
  // Broche dorado en forma de corazón
  const gold = new THREE.MeshPhysicalMaterial({
    color: '#f7d48f',
    metalness: 0.6,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.15,
    emissive: '#6b4a14',
    emissiveIntensity: 0.4,
    envMapIntensity: 6,
  })
  const snap = new THREE.Mesh(
    new THREE.ExtrudeGeometry(heartShape(0.26), {
      depth: 0.03,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.014,
      bevelSegments: 4,
      curveSegments: 24,
    }),
    gold,
  )
  snap.position.set(LW / 2 - 0.4, 0.01, LFRONT + 0.06)
  rig.add(snap)

  // Cinta separadora de raso que asoma por abajo
  const ribbonShape = new THREE.Shape()
  ribbonShape.moveTo(-0.055, 0)
  ribbonShape.lineTo(0.055, 0)
  ribbonShape.lineTo(0.055, -0.42)
  ribbonShape.lineTo(0, -0.36)
  ribbonShape.lineTo(-0.055, -0.42)
  ribbonShape.closePath()
  const ribbon = new THREE.Mesh(
    new THREE.ShapeGeometry(ribbonShape),
    new THREE.MeshPhysicalMaterial({
      color: '#f7a8c6',
      roughness: 0.35,
      sheen: 1,
      sheenColor: new THREE.Color('#ffe3ee'),
      side: THREE.DoubleSide,
    }),
  )
  ribbon.position.set(0.55, -LH / 2 + 0.06, 0.02)
  ribbon.rotation.z = 0.08
  rig.add(ribbon)

  return (hex: string) => {
    for (const { mat, shade } of mats) mat.color.set(hex).multiplyScalar(shade)
  }
}

/** Versión más oscura y cálida del color, para las orejas y patas del perrito. */
function caramelOf(hex: string): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 }
  new THREE.Color(hex).getHSL(hsl, THREE.SRGBColorSpace)
  return new THREE.Color().setHSL(
    hsl.h,
    Math.min(0.55, hsl.s * 0.9 + 0.05),
    Math.max(0.4, hsl.l - 0.27),
    THREE.SRGBColorSpace,
  )
}

interface Props {
  color: string
  /** Se llama si no hay WebGL o falla la escena: la pantalla vuelve a la portada en CSS. */
  onFail: () => void
  /** Quieto (sin balanceo ni puntero), para fotografiarlo en el video. */
  still?: boolean
  /** Muestra la parte de atrás (girado 180°). Solo con still. */
  back?: boolean
  /** Se llama cuando ya se dibujó: entrega el lienzo para fotografiarlo. */
  onReady?: (canvas: HTMLCanvasElement) => void
  /** Modelo de peluche; la escena se vuelve a armar si cambia (el padre usa `key`). */
  model: 'osito' | 'perrito' | 'clasico'
}

interface Api {
  setColor: (hex: string) => void
}

export default function Cover3D({ color, onFail, model, still = false, back = false, onReady }: Props) {
  const dog = model === 'perrito'
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<Api | null>(null)
  const latest = useRef({ color })
  latest.current = { color }
  const failRef = useRef(onFail)
  failRef.current = onFail
  const readyRef = useRef(onReady)
  readyRef.current = onReady

  useEffect(() => {
    const el = host.current
    if (!el) return
    let alive = true
    let cleanup = () => {}

    ;(async () => {
      let fur: THREE.Texture | null = null
      try {
        fur = await new THREE.TextureLoader().loadAsync('/textures/peluche.jpg')
      } catch {
        fur = null
      }
      if (!alive) {
        fur?.dispose()
        return
      }

      let renderer: THREE.WebGLRenderer
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          preserveDrawingBuffer: true, // para poder fotografiar la portada en el video
        })
      } catch {
        fur?.dispose()
        failRef.current()
        return
      }
      const mobile = /iPhone|iPad|Android/i.test(navigator.userAgent)
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2))
      renderer.setClearColor(0x000000, 0)
      // Tonos suaves sin quemar los pasteles
      renderer.toneMapping = THREE.NeutralToneMapping
      renderer.toneMappingExposure = 1.0
      const canvas = renderer.domElement
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
      el.appendChild(canvas)
      const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy())

      const scene = new THREE.Scene()
      // Luz de estudio difusa (reflejos suaves en todo el peluche, como foto de producto)
      const pmrem = new THREE.PMREMGenerator(renderer)
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
      pmrem.dispose()
      scene.environment = envTex
      scene.environmentIntensity = 0.3
      const camera = new THREE.PerspectiveCamera(30, 6 / 7, 0.1, 50)
      // El cuerpo ocupa ~88% del alto del lienzo: queda margen para el giro
      camera.position.set(0, 0, BODY_H / 0.88 / 2 / Math.tan((30 / 2) * (Math.PI / 180)))
      const rig = new THREE.Group()
      scene.add(rig)

      let setColor: (hex: string) => void
      let hair: THREE.Texture | null = null
      if (model === 'clasico') {
        setColor = buildLeather(rig, maxAniso)
      } else {
      // ---- materiales de peluche (el color se cambia desde afuera con setColor)
      const tinted: { mat: THREE.MeshPhysicalMaterial; lighten: number; caramel: boolean; shade: number }[] = []
      const white = new THREE.Color('#ffffff')
      function furTexture(rx: number, ry: number) {
        if (!fur) return null
        const t = fur.clone()
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        t.repeat.set(rx, ry)
        t.colorSpace = THREE.SRGBColorSpace
        t.anisotropy = maxAniso
        t.needsUpdate = true
        return t
      }
      function plush(
        rx: number,
        ry: number,
        opts: { lighten?: number; fixed?: string; caramel?: boolean; shade?: number } = {},
        bumped = true,
      ) {
        const t = furTexture(rx, ry)
        const mat = new THREE.MeshPhysicalMaterial({
          color: opts.fixed ?? '#f2a7c3',
          map: t,
          bumpMap: bumped ? t : null,
          bumpScale: 1.4,
          roughness: 0.95,
          metalness: 0,
          sheen: 1,
          sheenRoughness: 0.5,
          sheenColor: new THREE.Color('#ffffff'),
        })
        // La superficie base (la "piel" bajo el pelo) va más oscura: da profundidad en cualquier color
        if (!opts.fixed)
          tinted.push({ mat, lighten: opts.lighten ?? 0, caramel: !!opts.caramel, shade: bumped ? (opts.shade ?? 1) : 1 })
        return mat
      }
      setColor = (hex: string) => {
        const base = new THREE.Color(hex)
        const warm = caramelOf(hex)
        for (const { mat, lighten, caramel, shade } of tinted) {
          mat.color.copy(caramel ? warm : base).lerp(white, lighten).multiplyScalar(shade)
          mat.sheenColor.copy(caramel ? warm : base).lerp(white, 0.3)
        }
      }

      // ---- pelaje: capas (shells) apiladas sobre la superficie; cada una deja ver solo las hebras
      // que llegan a su altura. Abajo más oscuras (sombra entre pelos), arriba más claras.
      hair = hairTexture()
      const LAYERS = mobile ? 12 : 20
      function furShells(
        mesh: THREE.Mesh,
        hx: number,
        hy: number,
        rx: number,
        ry: number,
        opts: { lighten?: number; caramel?: boolean; shade?: number } = {},
      ) {
        for (let i = 1; i <= LAYERS; i++) {
          const k = i / LAYERS
          const mat = plush(rx, ry, opts, false)
          const uniforms = {
            uHair: { value: hair },
            uHairRepeat: { value: new THREE.Vector2(hx, hy) },
            uLayer: { value: k },
            uOffset: { value: FUR * k },
          }
          mat.customProgramCacheKey = () => 'fur-shell'
          mat.onBeforeCompile = (sh) => {
            Object.assign(sh.uniforms, uniforms)
            sh.vertexShader = sh.vertexShader
              .replace(
                '#include <common>',
                '#include <common>\nuniform vec2 uHairRepeat;\nuniform float uOffset;\nuniform float uLayer;\nvarying vec2 vHairUv;',
              )
              .replace(
                '#include <project_vertex>',
                [
                  'vHairUv = uv * uHairRepeat;',
                  'vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);',
                  'mvPosition.xyz += normalize(normalMatrix * objectNormal) * uOffset;',
                  'mvPosition.y -= uOffset * uLayer * 0.3;',
                  'gl_Position = projectionMatrix * mvPosition;',
                ].join('\n'),
              )
            sh.fragmentShader = sh.fragmentShader
              .replace(
                '#include <common>',
                '#include <common>\nuniform sampler2D uHair;\nuniform float uLayer;\nvarying vec2 vHairUv;',
              )
              .replace(
                'void main() {',
                'void main() {\n  vec4 hairS = texture2D(uHair, vHairUv);\n  if (hairS.r < uLayer || hairS.b > 1.0 - 0.85 * uLayer / max(hairS.r, 0.01)) discard;',
              )
              .replace(
                '#include <color_fragment>',
                '#include <color_fragment>\n  diffuseColor.rgb *= mix(0.64, 1.1, pow(uLayer, 0.8)) * mix(0.86, 1.12, hairS.g);',
              )
          }
          const shell = new THREE.Mesh(mesh.geometry, mat)
          mesh.add(shell)
        }
      }

      // ---- cuerpo inflado + canto de las hojas
      const body = new THREE.Mesh(new RoundedBoxGeometry(BODY_W, BODY_H, BODY_D, 8, 0.2), plush(3, 3.5, { lighten: 0.03, shade: 0.68 }))
      rig.add(body)
      furShells(body, 4.3, 4.8, 3, 3.5, { lighten: 0.03 })
      const pages = new THREE.Mesh(
        new THREE.BoxGeometry(BODY_W - 0.1, BODY_H - 0.1, 0.3),
        new THREE.MeshStandardMaterial({ color: '#f6f1ec', roughness: 0.9 }),
      )
      pages.position.set(0.07, -0.07, -0.04)
      rig.add(pages)

      // ---- cara bordada (mejillas, hocico, boca, título) sobre un plano pegado al frente
      const colorCv = document.createElement('canvas')
      const bumpCv = document.createElement('canvas')
      colorCv.width = bumpCv.width = VB_W * 2
      colorCv.height = bumpCv.height = VB_H * 2
      drawFace(colorCv, bumpCv, dog)
      const faceTex = new THREE.CanvasTexture(colorCv)
      faceTex.colorSpace = THREE.SRGBColorSpace
      faceTex.anisotropy = maxAniso
      const bumpTex = new THREE.CanvasTexture(bumpCv)
      bumpTex.anisotropy = maxAniso
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(BODY_W - 0.04, BODY_H - 0.04),
        new THREE.MeshStandardMaterial({
          map: faceTex,
          bumpMap: bumpTex,
          bumpScale: 2.2,
          roughness: 0.92,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      )
      face.position.z = FRONT + FUR + 0.004
      rig.add(face)

      // ---- formas de peluche: nada de esferas perfectas. Cada oreja y patita tiene bultitos de
      // relleno, un contorno algo irregular y, en las patas, los deditos abultados.
      type Shape = (p: THREE.Vector3) => number
      function lumpy(seed: number, bumps: { dir: THREE.Vector3; amp: number; w: number }[] = []): Shape {
        let t = seed * 9301 + 49297
        const rnd = () => {
          t = (t * 16807) % 2147483647
          return t / 2147483647
        }
        const waves = [0, 1, 2, 3].map((i) => ({
          k: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(2 + i * 1.6),
          ph: rnd() * Math.PI * 2,
          amp: [0.085, 0.055, 0.03, 0.015][i],
        }))
        return (p) => {
          let r = 1
          for (const w of waves) r += w.amp * Math.sin(w.k.dot(p) + w.ph)
          for (const b of bumps) r += b.amp * Math.exp(-(1 - b.dir.dot(p)) / b.w)
          // Un poco más plana atrás, donde va cosida al cuerpo
          if (p.z < 0) r *= 1 + p.z * 0.12
          return r
        }
      }
      function shaped(geo: THREE.BufferGeometry, fn: Shape, q?: THREE.Quaternion, scale = 1) {
        const g = geo.clone()
        if (q) g.applyQuaternion(q)
        const pos = g.attributes.position
        const v = new THREE.Vector3()
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i)
          const len = v.length() || 1
          v.multiplyScalar((fn(v.clone().divideScalar(len)) * scale) / len * len)
          pos.setXYZ(i, v.x, v.y, v.z)
        }
        g.computeVertexNormals()
        return g
      }
      const dirOf = (dx: number, dy: number) =>
        new THREE.Vector3(dx, dy, Math.sqrt(Math.max(0.0001, 1 - dx * dx - dy * dy))).normalize()

      // ---- ayudante: casquete que sigue la superficie de la oreja o patita (interior, almohadillas)
      const Y_AXIS = new THREE.Vector3(0, 1, 0)
      function cap(parent: THREE.Object3D, dx: number, dy: number, theta: number, mat: THREE.Material, fn: Shape) {
        const q = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, dirOf(dx, dy))
        const m = new THREE.Mesh(shaped(new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, theta), fn, q, 1.02), mat)
        // Por encima del pelo, para que las almohadillas y el interior de la oreja no queden tapados
        m.position.z = (FUR * 1.25) / (parent.scale.z || 1)
        parent.add(m)
      }
      const sphereGeo = new THREE.SphereGeometry(1, 48, 32)
      const limbGeo = new THREE.SphereGeometry(1, 72, 48)
      // Interior de la oreja y almohadillas: tela de gamuza (minky corto) cosida con hilo a pespunte.
      // El lienzo va del centro (arriba) al borde (abajo); la costura da la vuelta cerca del borde.
      const suede = (hex: string, dashes: number) => {
        const W = 512
        const H = 160
        const col = document.createElement('canvas')
        const bmp = document.createElement('canvas')
        col.width = bmp.width = W
        col.height = bmp.height = H
        const c = col.getContext('2d')!
        const b = bmp.getContext('2d')!
        // Color: centro un poco más claro (relleno abultado), borde más oscuro (se hunde en la costura)
        const g = c.createLinearGradient(0, 0, 0, H)
        const base = new THREE.Color(hex)
        const hi = base.clone().lerp(new THREE.Color('#ffffff'), 0.1)
        const lo = base.clone().multiplyScalar(0.72)
        g.addColorStop(0, `#${hi.getHexString()}`)
        g.addColorStop(0.7, hex)
        g.addColorStop(1, `#${lo.getHexString()}`)
        c.fillStyle = g
        c.fillRect(0, 0, W, H)
        b.fillStyle = '#808080'
        b.fillRect(0, 0, W, H)
        // Grano de gamuza: miles de fibritas cortas, claras y oscuras
        for (let i = 0; i < 9000; i++) {
          const x = Math.random() * W
          const y = Math.random() * H
          const light = Math.random() < 0.5
          c.fillStyle = light ? 'rgba(255,240,230,.07)' : 'rgba(0,0,0,.08)'
          c.fillRect(x, y, 1 + Math.random() * 2, 1)
          b.fillStyle = light ? 'rgba(255,255,255,.25)' : 'rgba(0,0,0,.25)'
          b.fillRect(x, y, 1 + Math.random() * 2, 1)
        }
        // Costura: canal hundido y puntadas de hilo encima
        const sy = H * 0.84
        b.strokeStyle = 'rgba(0,0,0,.55)'
        b.lineWidth = 9
        b.beginPath()
        b.moveTo(0, sy)
        b.lineTo(W, sy)
        b.stroke()
        const step = W / dashes
        for (let i = 0; i < dashes; i++) {
          const x0 = i * step + step * 0.18
          const x1 = x0 + step * 0.62
          c.lineCap = b.lineCap = 'round'
          c.strokeStyle = 'rgba(40,15,10,.45)'
          c.lineWidth = 7
          c.beginPath()
          c.moveTo(x0, sy + 1.5)
          c.lineTo(x1, sy + 1.5)
          c.stroke()
          c.strokeStyle = '#f7d9cc'
          c.lineWidth = 5
          c.beginPath()
          c.moveTo(x0, sy)
          c.lineTo(x1, sy)
          c.stroke()
          // Brillo del hilo trenzado
          c.strokeStyle = 'rgba(255,255,255,.55)'
          c.lineWidth = 1.5
          c.beginPath()
          c.moveTo(x0 + 2, sy - 1)
          c.lineTo(x1 - 2, sy - 1)
          c.stroke()
          b.strokeStyle = '#ffffff'
          b.lineWidth = 6
          b.beginPath()
          b.moveTo(x0, sy)
          b.lineTo(x1, sy)
          b.stroke()
        }
        const map = new THREE.CanvasTexture(col)
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = maxAniso
        const bumpMap = new THREE.CanvasTexture(bmp)
        bumpMap.anisotropy = maxAniso
        return new THREE.MeshPhysicalMaterial({
          map,
          bumpMap,
          bumpScale: 2.2,
          roughness: 0.9,
          sheen: 0.8,
          sheenRoughness: 0.4,
          sheenColor: new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), 0.4),
        })
      }
      const innerEar = suede('#8a5444', 26)
      const earOpts = dog ? { caramel: true, shade: 0.6 } : { lighten: 0.06, shade: 0.6 }

      // ---- orejas. Osito: redondas con interior marrón. Perrito: caídas, inclinadas hacia la carita.
      for (const s of [-1, 1]) {
        const g = new THREE.Group()
        if (dog) {
          g.position.set(X(AXIS + s * 150), Y(132), FRONT - 0.03)
          g.rotation.z = (-s * 32 * Math.PI) / 180
          g.scale.set(0.4625, 0.575, 0.22)
        } else {
          g.position.set(X(AXIS + s * 141), Y(130), FRONT - 0.03)
          g.rotation.z = (-s * 14 * Math.PI) / 180
          g.scale.set(0.5125, 0.475, 0.2)
        }
        const fn = lumpy(s > 0 ? 3 : 7)
        const limb = new THREE.Mesh(shaped(limbGeo, fn), plush(2.5, 2, earOpts))
        g.add(limb)
        furShells(limb, 3.2, 1.9, 2.5, 2, earOpts)
        if (!dog) cap(g, 0, 0.02, 0.44, innerEar, fn)
        rig.add(g)
      }

      // ---- patitas con su almohadilla y deditos
      const toes: [number, number, number][] = dog
        ? [
            [0, -0.277, 0.4],
            [-0.468, 0.103, 0.14],
            [-0.166, 0.338, 0.14],
            [0.166, 0.338, 0.14],
            [0.468, 0.103, 0.14],
          ]
        : [
            [0, -0.337, 0.4],
            [-0.47, 0.043, 0.14],
            [-0.17, 0.29, 0.14],
            [0.17, 0.29, 0.14],
            [0.47, 0.043, 0.14],
          ]
      const padBig = suede(dog ? PUP_PAW : BROWN, 22)
      const padToe = suede(dog ? PUP_PAW : BROWN, 9)
      for (const s of [-1, 1]) {
        const g = new THREE.Group()
        if (dog) {
          g.position.set(X(AXIS + s * 140), Y(585), FRONT - 0.03)
          g.scale.set(0.5125, 0.4875, 0.2)
        } else {
          g.position.set(X(AXIS + s * 140), Y(575), FRONT - 0.03)
          g.scale.set(0.5, 0.4625, 0.2)
        }
        // Cada dedito abulta la patita; la almohadilla grande la infla un poco abajo
        const fn = lumpy(s > 0 ? 11 : 17, [
          ...toes.slice(1).map(([dx, dy]) => ({ dir: dirOf(dx, dy), amp: 0.07, w: 0.025 })),
          { dir: dirOf(toes[0][0], toes[0][1]), amp: 0.05, w: 0.06 },
        ])
        const limb = new THREE.Mesh(shaped(limbGeo, fn), plush(2.5, 2, earOpts))
        g.add(limb)
        furShells(limb, 3.2, 1.9, 2.5, 2, earOpts)
        for (const [dx, dy, th] of toes) cap(g, dx, dy, th, th > 0.3 ? padBig : padToe, fn)
        rig.add(g)
      }
      // ---- ojos y nariz brillantes
      const glossy = new THREE.MeshPhysicalMaterial({
        color: DARK,
        roughness: 0.15,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
      })
      const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' })
      function ellipsoid(
        mat: THREE.Material,
        px: number,
        py: number,
        sx: number,
        sy: number,
        sz: number,
        z = FRONT,
      ) {
        const m = new THREE.Mesh(sphereGeo, mat)
        // Un poco adelante para que el pelo no tape los ojos ni la nariz
        m.position.set(X(px), Y(py), z + 0.02)
        m.scale.set(sx, sy, sz)
        rig.add(m)
        return m
      }
      if (dog) {
        // Ojos con aro oscuro, centro café y dos brillos; nariz ancha café
        const iris = new THREE.MeshPhysicalMaterial({
          color: '#4d2419',
          roughness: 0.2,
          clearcoat: 1,
          clearcoatRoughness: 0.1,
        })
        const ring = new THREE.MeshPhysicalMaterial({
          color: '#2c120d',
          roughness: 0.2,
          clearcoat: 1,
          clearcoatRoughness: 0.1,
        })
        for (const s of [-1, 1]) {
          const cx = AXIS + s * 87
          ellipsoid(ring, cx, 296, 0.14, 0.155, 0.07)
          ellipsoid(iris, cx, 296, 0.11, 0.125, 0.073, FRONT + 0.004)
          ellipsoid(shine, cx - 8, 286, 0.043, 0.048, 0.012, FRONT + 0.066)
          ellipsoid(shine, cx + 8, 308, 0.023, 0.023, 0.008, FRONT + 0.06)
        }
        const noseMat = new THREE.MeshPhysicalMaterial({
          color: PUP_BROWN,
          roughness: 0.2,
          clearcoat: 1,
          clearcoatRoughness: 0.1,
        })
        ellipsoid(noseMat, AXIS, 313, 0.12, 0.075, 0.05, FRONT + 0.01)
        ellipsoid(shine, AXIS - 7, 307, 0.04, 0.016, 0.008, FRONT + 0.058)
      } else {
        for (const s of [-1, 1]) {
          const cx = AXIS + s * 78
          ellipsoid(glossy, cx, 320, 0.13, 0.145, 0.07)
          ellipsoid(shine, cx - 6, 311, 0.036, 0.036, 0.012, FRONT + 0.062)
          ellipsoid(shine, cx + 7, 331, 0.02, 0.02, 0.008, FRONT + 0.058)
        }
        ellipsoid(glossy, AXIS, 354, 0.09, 0.065, 0.05, FRONT + 0.01)
        ellipsoid(shine, AXIS - 5, 349, 0.027, 0.014, 0.008, FRONT + 0.058)
      }

      }

      // ---- luces: base suave + luz principal que sigue al puntero + contraluz rosado
      scene.add(new THREE.HemisphereLight('#ffffff', '#ffd9e6', 0.8))
      const key = new THREE.DirectionalLight('#ffffff', 2.4)
      key.position.set(-2, 3, 4)
      scene.add(key)
      const rim = new THREE.DirectionalLight('#ffc2dc', 1.4)
      rim.position.set(3, 1, -3)
      scene.add(rim)

      api.current = {
        setColor,
      }
      setColor(latest.current.color)

      // ---- tamaño, puntero y animación
      const resize = () => {
        const w = el.clientWidth
        const h = el.clientHeight
        if (!w || !h) return
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
      }
      resize()
      const ro = new ResizeObserver(resize)
      ro.observe(el)

      const target = { x: 0, y: 0 }
      const cur = { x: 0, y: 0 }
      const onMove = (e: PointerEvent) => {
        const r = el.getBoundingClientRect()
        target.y = ((e.clientX - r.left) / r.width - 0.5) * 0.8
        target.x = ((e.clientY - r.top) / r.height - 0.5) * 0.55
      }
      const onLeave = () => {
        target.x = 0
        target.y = 0
      }
      el.addEventListener('pointermove', onMove)
      el.addEventListener('pointerleave', onLeave)
      el.addEventListener('pointercancel', onLeave)

      // En la foto para el video se esconde el canto crema de las hojas: así no se ven hojas "fuera" del binder.
      if (still) {
        rig.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
          const hex = m?.color?.getHexString?.()
          if (hex === 'f8f2ea' || hex === 'f6f1ec') o.visible = false
        })
      }

      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const clock = new THREE.Clock()
      let raf = 0
      let drawn = 0
      const frame = () => {
        raf = requestAnimationFrame(frame)
        const t = still ? 0 : clock.getElapsedTime()
        cur.x += (target.x - cur.x) * 0.08
        cur.y += (target.y - cur.y) * 0.08
        rig.rotation.y = still ? (back ? Math.PI - 0.12 : 0.12) : cur.y + (reduce ? 0 : Math.sin(t * 0.7) * 0.1)
        rig.rotation.x = still ? 0.02 : cur.x + (reduce ? 0 : Math.sin(t * 0.5) * 0.04)
        key.position.set(-2 + cur.y * 5, 3 - cur.x * 4, 4)
        renderer.render(scene, camera)
        if (++drawn === 3) readyRef.current?.(canvas)
      }
      frame()

      const onLost = (e: Event) => {
        e.preventDefault()
        failRef.current()
      }
      canvas.addEventListener('webglcontextlost', onLost)

      cleanup = () => {
        cancelAnimationFrame(raf)
        ro.disconnect()
        el.removeEventListener('pointermove', onMove)
        el.removeEventListener('pointerleave', onLeave)
        el.removeEventListener('pointercancel', onLeave)
        canvas.removeEventListener('webglcontextlost', onLost)
        scene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose()
            const mats = Array.isArray(o.material) ? o.material : [o.material]
            for (const m of mats) {
              if (m instanceof THREE.MeshPhysicalMaterial || m instanceof THREE.MeshStandardMaterial) {
                m.map?.dispose()
                m.bumpMap?.dispose()
              }
              m.dispose()
            }
          }
        })
        fur?.dispose()
        hair?.dispose()
        envTex.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
        canvas.remove()
        api.current = null
      }
    })().catch(() => failRef.current())

    return () => {
      alive = false
      cleanup()
    }
  }, [])

  useEffect(() => {
    api.current?.setColor(color)
  }, [color])

  // El lienzo es un poco más grande que la portada: así hay margen para el giro sin recortarla.
  return <div ref={host} className="pointer-events-auto absolute -inset-[6%]" style={{ touchAction: 'pan-y' }} />
}
