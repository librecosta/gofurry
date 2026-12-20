export type Crop = { x: number; y: number; size: number }
type ImageSize = { width: number; height: number }
export const corners = ['nw', 'ne', 'se', 'sw'] as const
export type Corner = typeof corners[number]

export function centered({ width, height }: ImageSize): Crop {
  const size = Math.min(width, height)
  return { x: Math.floor((width - size) / 2), y: Math.floor((height - size) / 2), size }
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)))

export function move(image: ImageSize, crop: Crop, dx: number, dy: number): Crop {
  const { x, y, size } = crop
  return { x: clamp(x + dx, 0, image.width - size), y: clamp(y + dy, 0, image.height - size), size }
}

// Project the pointer onto the diagonal through the stationary corner.
export function resize(image: ImageSize, crop: Crop, corner: Corner, dx: number, dy: number, scale: number): Crop {
  const left = corner.endsWith('w'), top = corner.startsWith('n')
  const x = left ? crop.x + crop.size : crop.x
  const y = top ? crop.y + crop.size : crop.y
  const max = Math.min(left ? x : image.width - x, top ? y : image.height - y)
  const hitSize = Math.min(Math.ceil(44 / scale), Math.floor(Math.min(image.width, image.height) / 2))
  const min = Math.min(crop.size, Math.max(128, hitSize))
  const delta = ((left ? -dx : dx) + (top ? -dy : dy)) / 2
  const size = clamp(crop.size + delta, min, max)
  return { x: left ? x - size : x, y: top ? y - size : y, size }
}

export function draw(canvas: HTMLCanvasElement, source: ImageBitmap, crop: Crop, background: string) {
  // Each target is immediately read back for encoding. Avoid uploading a
  // multi-megapixel source to a separate GPU surface for each size.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, crop.x, crop.y, crop.size, crop.size, 0, 0, canvas.width, canvas.height)
}
