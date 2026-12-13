/**
 * Diseño de la tapa interior (la cara de la izquierda al abrir el binder). Medidas en % de la cara (134 x 194).
 * - Mitad izquierda, hacia abajo: bolsillos de cuero apilados, uno sobre otro, donde se mete una foto, un ticket,
 *   un sticker, un papelito con una frase… (la parte baja de cada uno la tapa el cuero del bolsillo).
 * - El resto de la cara (arriba y la mitad derecha): fotitos pegadas de distintos tamaños, para decorar.
 * Posiciones: 0–3 son los bolsillos; 4–12 son las fotitos.
 */
export const PAGE_W = 134
export const PAGE_H = 194

export interface Box {
  left: number
  top: number
  w: number
  h: number
  /** Giro suave (grados) para que se vea pegado a mano. */
  rot?: number
}

/** Fracción baja de cada bolsillo que cubre el cuero (el resto deja ver lo que hay dentro). */
export const FLAP = 0.3

/** Bolsillos apilados: ocupan solo la mitad izquierda de la cara, de la mitad de la altura hacia abajo. */
export const POCKET_ROWS: Box[] = [
  { left: 5, top: 40, w: 47, h: 11 },
  { left: 5, top: 49, w: 47, h: 11 },
  { left: 5, top: 58, w: 47, h: 12.5 },
  { left: 5, top: 68, w: 47, h: 26 },
]

/** Fotitos de distintos tamaños: arriba y en toda la mitad derecha. */
export const PHOTO_FRAMES: Box[] = [
  { left: 9, top: 5, w: 33, h: 19, rot: -2 },
  { left: 46, top: 4, w: 26, h: 15, rot: 1.5 },
  { left: 75, top: 6, w: 19, h: 19, rot: -1 },
  { left: 47, top: 21, w: 20, h: 13, rot: 1 },
  { left: 71, top: 28, w: 23, h: 9, rot: 2 },
  { left: 58, top: 40, w: 34, h: 19, rot: 2 },
  { left: 58, top: 62, w: 20, h: 20, rot: -1.5 },
  { left: 80, top: 62, w: 13, h: 20, rot: 1 },
  { left: 58, top: 85, w: 35, h: 10, rot: -0.5 },
]

/** Posición del primer fotito (las anteriores son bolsillos). */
export const FRAME_START = POCKET_ROWS.length

export type FaceKind = 'cover' | undefined

/** ¿Esta posición de la tapa es un bolsillo (o un fotito)? */
export const isPocketPosition = (position: number) => position < FRAME_START

/** Proporción ancho/alto del recorte según dónde va la imagen. */
export function slotRatio(kind: FaceKind, position: number, cardRatio: number): number {
  if (kind !== 'cover') return cardRatio
  if (isPocketPosition(position)) {
    const b = POCKET_ROWS[position] ?? POCKET_ROWS[0]
    // Solo se ve la ventana de arriba; el cuero tapa el resto.
    return (b.w * PAGE_W) / (b.h * (1 - FLAP) * PAGE_H)
  }
  const b = PHOTO_FRAMES[position - FRAME_START] ?? PHOTO_FRAMES[0]
  return (b.w * PAGE_W) / (b.h * PAGE_H)
}
