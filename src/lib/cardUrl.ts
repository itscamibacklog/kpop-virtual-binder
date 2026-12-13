import type { Card, Photo } from '../db'

// Una sola URL por imagen: no cambian después de guardarse, y así no parpadean
// cuando la base se vuelve a leer.
const cards = new Map<number, string>()
const photos = new Map<number, string>()

export function cardUrl(card: Card): string {
  const id = card.id!
  let url = cards.get(id)
  if (!url) {
    url = URL.createObjectURL(card.blob)
    cards.set(id, url)
  }
  return url
}

export function photoUrl(photo: Photo): string {
  const id = photo.id!
  let url = photos.get(id)
  if (!url) {
    url = URL.createObjectURL(photo.blob)
    photos.set(id, url)
  }
  return url
}
