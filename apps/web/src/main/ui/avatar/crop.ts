// Positions and lengths are fractions of the square viewport. One unit of zoom
// covers the frame on the shorter axis, independent of CSS pixels and DPR.
export type Point = { x: number; y: number }
export type Crop = Point & { zoom: number }
type Size = { width: number; height: number }
export const center = { x: .5, y: .5 }
export const fill = { ...center, zoom: 1 }
export const fit = (s: Size) => Math.min(s.width, s.height) / Math.max(s.width, s.height)
export const minimum = (s: Size) => Math.min(.25, fit(s) / 2)
export const maximum = 6

function extent(s: Size, zoom: number) {
  const scale = zoom / Math.min(s.width, s.height)
  return { w: scale * s.width, h: scale * s.height }
}

export function transform(s: Size, crop: Crop, zoom: number, from = center, to = from): Crop {
  zoom = Math.min(maximum, Math.max(minimum(s), zoom))
  const { w, h } = extent(s, zoom)
  function bound(c: number, span: number) {
    const extra = Math.max(0, span / 2 - .12)
    return Math.min(1 + extra, Math.max(-extra, c))
  }
  return {
    x: bound(to.x + (crop.x - from.x) * zoom / crop.zoom, w),
    y: bound(to.y + (crop.y - from.y) * zoom / crop.zoom, h),
    zoom,
  }
}

export function draw(canvas: HTMLCanvasElement, source: ImageBitmap, crop: Crop, background: string) {
  const ctx = canvas.getContext('2d')!
  const n = canvas.width
  ctx.clearRect(0, 0, n, n)
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, n, n)
  }
  const { w, h } = extent(source, crop.zoom)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, (crop.x - w / 2) * n, (crop.y - h / 2) * n, w * n, h * n)
}
