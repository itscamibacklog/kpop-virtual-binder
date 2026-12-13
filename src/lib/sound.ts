// Sonido de pasar una hoja: papel real, muy suave, tipo ASMR. Se sintetiza con Web Audio
// (no hay archivos de audio) y se puede silenciar.
const KEY = 'virtual-binder-sound'

export function isSoundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Sin almacenamiento: el cambio dura solo esta visita.
  }
}

let ctx: AudioContext | null = null
const noises = new WeakMap<BaseAudioContext, AudioBuffer>()

function noiseBuffer(c: BaseAudioContext): AudioBuffer {
  const cached = noises.get(c)
  if (cached) return cached
  const len = c.sampleRate
  const noise = c.createBuffer(1, len, c.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  noises.set(c, noise)
  return noise
}

/** Contexto de audio compartido (se crea la primera vez que se necesita). */
export function getAudioContext(): AudioContext {
  ctx ??= new AudioContext()
  return ctx
}

interface PlayOptions {
  /** Destino distinto de los parlantes (por ejemplo, la pista de audio de un video que se está grabando). */
  out?: AudioNode
  /** Suena aunque el sonido esté silenciado (al grabar un video). */
  force?: boolean
  /** Otro contexto (por ejemplo, uno sin conexión para armar el audio de un video) y en qué segundo suena. */
  context?: BaseAudioContext
  at?: number
}

/** Un roce de papel: ruido filtrado que sube de tono y se apaga, con crujiditos y un toque suave al caer. */
export function playPageTurn(duration = 0.85, opts: PlayOptions = {}) {
  if (!opts.force && !isSoundOn()) return
  try {
    const c: BaseAudioContext = opts.context ?? getAudioContext()
    if (!opts.context && c.state === 'suspended') void (c as AudioContext).resume()
    const t = opts.at ?? c.currentTime
    const master = c.createGain()
    master.gain.value = 0.9
    master.connect(opts.out ?? c.destination)

    // Roce principal
    const swish = c.createBufferSource()
    swish.buffer = noiseBuffer(c)
    const band = c.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = 0.8
    band.frequency.setValueAtTime(1500, t)
    band.frequency.exponentialRampToValueAtTime(5200, t + duration * 0.5)
    band.frequency.exponentialRampToValueAtTime(2400, t + duration)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.14)
    g.gain.linearRampToValueAtTime(0.06, t + duration * 0.6)
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    swish.connect(band).connect(g).connect(master)
    swish.start(t)
    swish.stop(t + duration + 0.05)

    // Crujiditos de las fibras del papel
    for (let i = 0; i < 7; i++) {
      const at = t + 0.06 + Math.random() * duration * 0.75
      const click = c.createBufferSource()
      click.buffer = noiseBuffer(c)
      const hp = c.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 3500 + Math.random() * 2500
      const cg = c.createGain()
      const vol = 0.02 + Math.random() * 0.03
      cg.gain.setValueAtTime(vol, at)
      cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.012 + Math.random() * 0.012)
      click.connect(hp).connect(cg).connect(master)
      click.start(at, Math.random() * 0.5)
      click.stop(at + 0.05)
    }

    // Toque suave de la hoja al apoyarse
    const land = t + duration * 0.9
    const thud = c.createBufferSource()
    thud.buffer = noiseBuffer(c)
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 650
    const tg = c.createGain()
    tg.gain.setValueAtTime(0.0001, land)
    tg.gain.exponentialRampToValueAtTime(0.07, land + 0.012)
    tg.gain.exponentialRampToValueAtTime(0.0001, land + 0.11)
    thud.connect(lp).connect(tg).connect(master)
    thud.start(land)
    thud.stop(land + 0.15)
  } catch {
    // Si el navegador no deja reproducir audio, el giro sigue sin sonido.
  }
}
