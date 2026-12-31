export type Device = 'desktop' | 'mobile'
export type Placement = { x: number; y: number; zoom: number }
export type Framing = { version: 1; desktop: Placement; mobile: Placement }
export type Size = { width: number; height: number }
export type Cover = Size & { asset: string; framing: Framing }
export const centered = (): Placement => ({ x: 0.5, y: 0.5, zoom: 1 })
export const initial = (): Framing => ({ version: 1, desktop: centered(), mobile: centered() })
export const ratio = { desktop: 3.5, mobile: 4 / 3 }
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

// All lengths below are relative to the viewport width. x/y describe the
// amount of available overflow above/left of the frame, independent of DPI.
export function bounds(source: Size, device: Device, zoom: number, aspect = ratio[device]) {
  const height = 1 / aspect
  const scale = Math.max(1 / source.width, height / source.height) * zoom
  const w = source.width * scale,
    h = source.height * scale
  return { w, h, dx: Math.max(0, w - 1), dy: Math.max(0, h - height) }
}

type Point = { x: number; y: number }
export function move(
  source: Size,
  device: Device,
  prev: Placement,
  value: number,
  from: Point = { x: 0.5, y: 0.5 / ratio[device] },
  to = from,
): Placement {
  const zoom = clamp(value, 1, 4)
  const before = bounds(source, device, prev.zoom)
  const after = bounds(source, device, zoom)
  const axis = (x: number, size: number, next: number, a: number, b: number) =>
    next < 1e-8 ? 0.5 : clamp((((size * x + a) * zoom) / prev.zoom - b) / next, 0, 1)
  return {
    x: axis(prev.x, before.dx, after.dx, from.x, to.x),
    y: axis(prev.y, before.dy, after.dy, from.y, to.y),
    zoom,
  }
}

export function cropStyle(source: Size, device: Device, frame: Placement, aspect = ratio[device]) {
  const { w, h, dx, dy } = bounds(source, device, frame.zoom, aspect)
  return {
    width: w * 100 + '%',
    height: h * aspect * 100 + '%',
    transform: 'translate(' + (-100 * dx * frame.x) / w + '%, ' + (-100 * dy * frame.y) / h + '%)',
  }
}

export function variant(
  source: Size,
  device: Device,
  frame: Placement,
  width: number,
  dpr: number,
  aspect = ratio[device],
) {
  const { w, h } = bounds(source, device, frame.zoom, aspect)
  const side = Math.max(w, h) * width * dpr
  return side <= 640 ? 640 : side <= 1280 ? 1280 : 2560
}
