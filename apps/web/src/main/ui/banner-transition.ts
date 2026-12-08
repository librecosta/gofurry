import { animate, type AnimationPlaybackControls } from 'motion/react'
import { captureLiquidFrame, createLiquidRenderer, drawBannerFace, type LiquidDirection } from './banner-liquid'

export function createBannerTransition(host: HTMLElement, onMoving: (moving: boolean) => void, allowCanvasFallback = false) {
  let renderer: ReturnType<typeof createLiquidRenderer>
  let playback: AnimationPlaybackControls | undefined
  let preferWebGL = true
  let useWebGL: boolean | undefined
  const from = document.createElement('canvas')
  const to = document.createElement('canvas')
  const snapshot = document.createElement('canvas')
  const resize = new ResizeObserver(() => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    if (playback && renderer && (renderer.canvas.width !== Math.round(host.clientWidth * dpr)
      || renderer.canvas.height !== Math.round(host.clientHeight * dpr))) finish()
  })

  function finish() {
    playback?.stop()
    playback = undefined
    host.hidden = true
    onMoving(false)
  }

  function releaseRenderer() {
    if (!renderer) return
    const { canvas } = renderer
    canvas.removeEventListener('webglcontextlost', contextLost)
    renderer.dispose()
    canvas.remove()
    renderer = null
  }

  function contextLost() {
    preferWebGL = false
    finish()
    releaseRenderer()
  }

  function start(previous: HTMLImageElement | undefined, incoming: HTMLImageElement | undefined, direction: LiquidDirection) {
    const bounds = host.parentElement?.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    const width = Math.round((bounds?.width ?? 0) * dpr)
    const height = Math.round((bounds?.height ?? 0) * dpr)
    if (!previous?.complete || !previous.naturalWidth || !incoming?.complete || !incoming.naturalWidth || !width || !height) {
      finish()
      return
    }

    try {
      const readableTexture = (image: HTMLImageElement) =>
        image.crossOrigin === 'anonymous' || new URL(image.currentSrc).origin === location.origin
      const nextUseWebGL = preferWebGL && (!allowCanvasFallback ||
        (readableTexture(previous) && readableTexture(incoming) && !(playback && useWebGL === false)))
      // Capture before replacing or resizing the renderer.
      const interrupted = playback && renderer && captureLiquidFrame(renderer.canvas, snapshot)
      playback?.stop()
      if (renderer && useWebGL !== nextUseWebGL) releaseRenderer()
      if (!renderer) {
        useWebGL = nextUseWebGL
        renderer = createLiquidRenderer(nextUseWebGL)
        renderer?.canvas.addEventListener('webglcontextlost', contextLost)
      }
      if (!renderer || !drawBannerFace(to, incoming, width, height)) {
        finish()
        return
      }

      const effect = renderer
      if (!interrupted && !drawBannerFace(from, previous, width, height)) {
        finish()
        return
      }

      if (effect.canvas.width !== width) effect.canvas.width = width
      if (effect.canvas.height !== height) effect.canvas.height = height
      effect.prepare(interrupted ? snapshot : from, to)
      effect.draw(0, direction)
      if (effect.canvas.parentElement !== host) host.append(effect.canvas)
      host.hidden = false
      onMoving(true)
      playback = animate(0, 1, {
        duration: 1.6,
        ease: 'linear',
        onUpdate: progress => effect.draw(progress, direction),
        onComplete: finish,
      })
    } catch {
      // An image may display normally even when its origin prevents texture upload.
      finish()
      releaseRenderer()
    }
  }

  if (host.parentElement) resize.observe(host.parentElement)
  return {
    start,
    finish,
    dispose() {
      resize.disconnect()
      playback?.stop()
      releaseRenderer()
      for (const buffer of [from, to, snapshot]) {
        buffer.width = 0
        buffer.height = 0
      }
    },
  }
}
