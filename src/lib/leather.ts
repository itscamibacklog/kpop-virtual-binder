// Grano fino de cuero sintético (ruido casi imperceptible), compartido por la portada y la tapa interior.
export const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .09 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>",
)}")`

export const LEATHER_SHEEN =
  'linear-gradient(135deg, rgba(255,255,255,.38) 0%, rgba(255,255,255,.06) 42%, rgba(0,0,0,.08) 100%)'
