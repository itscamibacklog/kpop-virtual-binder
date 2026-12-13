/**
 * Arma un MP4 estándar (H.264 + AAC) con WebCodecs, sin librerías.
 *
 * Por qué no MediaRecorder: Chrome graba el canvas marcado como "rango completo" (full range). Muchos
 * reproductores (Windows, Instagram, varios celulares) ignoran esa marca: los colores salían pálidos, el
 * rosa se veía blanco y, si el reproductor alternaba entre las dos lecturas, el video parpadeaba.
 * Aquí el video se codifica cuadro por cuadro, a 30 cuadros fijos por segundo, y se marca como BT.709
 * de rango normal, que todos los reproductores leen igual.
 */

interface Sample {
  data: Uint8Array
  key: boolean
}

export interface Mp4Track {
  samples: Sample[]
  /** avcC (video) o AudioSpecificConfig (audio), tal como lo entrega el codificador. */
  config: Uint8Array
}

const enc = new TextEncoder()

function box(type: string, ...parts: (Uint8Array | number[])[]): Uint8Array {
  const body = parts.map((p) => (p instanceof Uint8Array ? p : new Uint8Array(p)))
  const size = 8 + body.reduce((a, b) => a + b.length, 0)
  const out = new Uint8Array(size)
  const dv = new DataView(out.buffer)
  dv.setUint32(0, size)
  out.set(enc.encode(type), 4)
  let o = 8
  for (const b of body) {
    out.set(b, o)
    o += b.length
  }
  return out
}
const full = (type: string, version: number, flags: number, ...parts: (Uint8Array | number[])[]) =>
  box(type, [version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255], ...parts)

const u16 = (v: number) => [(v >> 8) & 255, v & 255]
const u32 = (v: number) => [(v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255]
const zeros = (n: number) => new Array(n).fill(0)
const MATRIX = [...u32(0x10000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x10000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x40000000)]

function sampleTables(samples: Sample[], delta: number, offsets: number[], withSync: boolean): Uint8Array[] {
  const stts = full('stts', 0, 0, u32(1), u32(samples.length), u32(delta))
  const stsc = full('stsc', 0, 0, u32(1), u32(1), u32(1), u32(1))
  const stsz = full('stsz', 0, 0, u32(0), u32(samples.length), samples.flatMap((s) => u32(s.data.length)))
  const stco = full('stco', 0, 0, u32(offsets.length), offsets.flatMap((o) => u32(o)))
  const out = [stts, stsc, stsz, stco]
  if (withSync) {
    const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []))
    out.splice(1, 0, full('stss', 0, 0, u32(keys.length), keys.flatMap((k) => u32(k))))
  }
  return out
}

function videoTrak(t: Mp4Track, w: number, h: number, fps: number, offsets: number[]): Uint8Array {
  const timescale = fps * 1000
  const delta = 1000
  const dur = t.samples.length * delta
  const ms = Math.round((t.samples.length / fps) * 1000)
  const tkhd = full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(ms), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(w << 16), u32(h << 16))
  const mdhd = full('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(dur), u16(0x55c4), u16(0))
  const hdlr = full('hdlr', 0, 0, u32(0), enc.encode('vide'), zeros(12), enc.encode('Video\0'))
  // colr nclx: primarios, transferencia y matriz BT.709, rango normal (no "full range").
  const colr = box('colr', enc.encode('nclx'), u16(1), u16(1), u16(1), [0])
  const avc1 = box(
    'avc1',
    zeros(6), u16(1), zeros(16), u16(w), u16(h), u32(0x480000), u32(0x480000), u32(0), u16(1),
    zeros(32), u16(0x18), u16(0xffff),
    box('avcC', t.config),
    colr,
  )
  const stsd = full('stsd', 0, 0, u32(1), avc1)
  const stbl = box('stbl', stsd, ...sampleTables(t.samples, delta, offsets, true))
  const dinf = box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1)))
  const minf = box('minf', full('vmhd', 0, 1, zeros(8)), dinf, stbl)
  return box('trak', tkhd, box('mdia', mdhd, hdlr, minf))
}

function audioTrak(t: Mp4Track, rate: number, channels: number, offsets: number[]): Uint8Array {
  const delta = 1024
  const dur = t.samples.length * delta
  const ms = Math.round((dur / rate) * 1000)
  const tkhd = full('tkhd', 0, 3, u32(0), u32(0), u32(2), u32(0), u32(ms), zeros(8), u16(0), u16(1), u16(0x0100), u16(0), MATRIX, u32(0), u32(0))
  const mdhd = full('mdhd', 0, 0, u32(0), u32(0), u32(rate), u32(dur), u16(0x55c4), u16(0))
  const hdlr = full('hdlr', 0, 0, u32(0), enc.encode('soun'), zeros(12), enc.encode('Sound\0'))
  const asc = Array.from(t.config)
  const dsi = [0x05, asc.length, ...asc]
  const dcd = [0x04, 13 + dsi.length, 0x40, 0x15, 0, 0, 0, ...u32(128000), ...u32(128000), ...dsi]
  const esd = [0x03, 3 + dcd.length + 3, ...u16(2), 0, ...dcd, 0x06, 1, 0x02]
  const mp4a = box('mp4a', zeros(6), u16(1), zeros(8), u16(channels), u16(16), u16(0), u16(0), u32(rate << 16), full('esds', 0, 0, esd))
  const stsd = full('stsd', 0, 0, u32(1), mp4a)
  const stbl = box('stbl', stsd, ...sampleTables(t.samples, delta, offsets, false))
  const dinf = box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1)))
  const minf = box('minf', full('smhd', 0, 0, zeros(4)), dinf, stbl)
  return box('trak', tkhd, box('mdia', mdhd, hdlr, minf))
}

/** Une las pistas en un MP4 con el índice (moov) al principio, como lo prefieren redes y celulares. */
export function muxMp4(
  video: Mp4Track,
  v: { width: number; height: number; fps: number },
  audio?: Mp4Track & { rate: number; channels: number },
): Blob {
  const ftyp = box('ftyp', enc.encode('isom'), u32(512), enc.encode('isomiso2avc1mp41'))
  const durMs = Math.round((video.samples.length / v.fps) * 1000)

  const build = (base: number) => {
    let o = base
    const vOff = video.samples.map((s) => ((o += s.data.length), o - s.data.length))
    const aOff = audio ? audio.samples.map((s) => ((o += s.data.length), o - s.data.length)) : []
    const mvhd = full('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(durMs), u32(0x10000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(audio ? 3 : 2))
    const traks = [videoTrak(video, v.width, v.height, v.fps, vOff)]
    if (audio) traks.push(audioTrak(audio, audio.rate, audio.channels, aOff))
    return box('moov', mvhd, ...traks)
  }
  // El tamaño del moov no depende de los valores de los offsets: se arma una vez para medirlo y otra con los reales.
  const probe = build(0)
  const mdatSize = 8 + [...video.samples, ...(audio?.samples ?? [])].reduce((a, s) => a + s.data.length, 0)
  const moov = build(ftyp.length + probe.length + 8)
  const mdatHead = new Uint8Array([...u32(mdatSize), ...enc.encode('mdat')])
  const parts = [ftyp, moov, mdatHead, ...video.samples.map((s) => s.data), ...(audio?.samples ?? []).map((s) => s.data)] as BlobPart[]
  return new Blob(parts, { type: 'video/mp4' })
}

export function canEncodeMp4(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined'
}

/** Codifica cuadros de un canvas a H.264. `draw(i)` dibuja el cuadro i antes de capturarlo. */
export async function encodeVideo(
  canvas: HTMLCanvasElement,
  frames: number,
  fps: number,
  draw: (i: number) => void,
  onFrame: (i: number) => void,
): Promise<Mp4Track> {
  const samples: Sample[] = []
  let config: Uint8Array | null = null
  let failure: unknown = null
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      samples.push({ data, key: chunk.type === 'key' })
      const d = meta?.decoderConfig?.description
      if (d && !config) config = new Uint8Array(d instanceof ArrayBuffer ? d : (d as ArrayBufferView).buffer.slice(0))
    },
    error: (e) => (failure = e),
  })
  const base = {
    width: canvas.width,
    height: canvas.height,
    bitrate: 8_000_000,
    framerate: fps,
    avc: { format: 'avc' as const },
  }
  // High profile si se puede (mejor calidad); si no, Baseline.
  let cfg: VideoEncoderConfig = { ...base, codec: 'avc1.640028' }
  if (!(await VideoEncoder.isConfigSupported(cfg)).supported) cfg = { ...base, codec: 'avc1.42E028' }
  encoder.configure(cfg)
  const us = 1_000_000 / fps
  for (let i = 0; i < frames; i++) {
    if (failure) throw failure
    draw(i)
    const frame = new VideoFrame(canvas, { timestamp: Math.round(i * us), duration: Math.round(us) })
    encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 })
    frame.close()
    onFrame(i)
    // No llenar la memoria: esperar a que el codificador vaya sacando cuadros.
    while (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 1))
    if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0))
  }
  await encoder.flush()
  encoder.close()
  if (failure) throw failure
  if (!config) throw new Error('El codificador de video no devolvió su configuración.')
  return { samples, config }
}

/** Codifica un AudioBuffer (ya renderizado) a AAC. Devuelve null si el navegador no puede. */
export async function encodeAudio(buf: AudioBuffer): Promise<(Mp4Track & { rate: number; channels: number }) | null> {
  if (typeof AudioEncoder === 'undefined') return null
  const cfg = { codec: 'mp4a.40.2', sampleRate: buf.sampleRate, numberOfChannels: buf.numberOfChannels, bitrate: 128000 }
  if (!(await AudioEncoder.isConfigSupported(cfg)).supported) return null
  const samples: Sample[] = []
  let config: Uint8Array | null = null
  let failure: unknown = null
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      samples.push({ data, key: true })
      const d = meta?.decoderConfig?.description
      if (d && !config) config = new Uint8Array(d instanceof ArrayBuffer ? d : (d as ArrayBufferView).buffer.slice(0))
    },
    error: (e) => (failure = e),
  })
  encoder.configure(cfg)
  const step = 4800
  const ch = buf.numberOfChannels
  for (let s = 0; s < buf.length; s += step) {
    const n = Math.min(step, buf.length - s)
    const planar = new Float32Array(n * ch)
    for (let c = 0; c < ch; c++) planar.set(buf.getChannelData(c).subarray(s, s + n), c * n)
    const data = new AudioData({
      format: 'f32-planar',
      sampleRate: buf.sampleRate,
      numberOfFrames: n,
      numberOfChannels: ch,
      timestamp: Math.round((s / buf.sampleRate) * 1_000_000),
      data: planar,
    })
    encoder.encode(data)
    data.close()
  }
  await encoder.flush()
  encoder.close()
  if (failure || samples.length === 0) return null
  // Sin configuración AAC explícita: AAC-LC con la frecuencia y canales del buffer.
  if (!config) {
    const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000]
    const idx = rates.indexOf(buf.sampleRate)
    config = new Uint8Array([(2 << 3) | (idx >> 1), ((idx & 1) << 7) | (ch << 3)])
  }
  return { samples, config, rate: buf.sampleRate, channels: ch }
}
