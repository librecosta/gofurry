import { memo, useEffect, useState, type ComponentProps } from 'react'
import { useStartPreferences } from '../preferences'
import styles from './start-material.module.scss'

const loadBinding = () => import('./start-liquid')
type Binding = Awaited<ReturnType<typeof loadBinding>>['default']
type Surface = 'search' | 'clock' | 'quick-icon' | 'widget' | 'launcher'

export function useLiquidSupport(enabled: boolean) {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === 'undefined') return
    let mounted = true
    void loadBinding().then(module => {
      if (mounted) setAvailable(module.liquidSupported)
    }, () => { /* Leave refraction unavailable on a chunk failure. */ })
    return () => { mounted = false }
  }, [enabled])
  return available
}

const visibilityListeners = new Map<Element, (visible: boolean) => void>()
let visibilityObserver: IntersectionObserver | undefined

function observeSurface(node: HTMLElement, onVisibility: (visible: boolean) => void) {
  // Observe actual layout so CSS breakpoints, overflow and keyed reordering
  // all use the same visibility rule without duplicating the responsive CSS.
  const observer = visibilityObserver ??= new IntersectionObserver((entries, source) => {
    if (source !== visibilityObserver) return
    for (const entry of entries) {
      const { width, height } = entry.intersectionRect
      visibilityListeners.get(entry.target)?.(entry.isIntersecting && width > 0 && height > 0)
    }
    // Distinguish touching a viewport edge from showing some area.
  }, { threshold: [0, Number.EPSILON] })
  visibilityListeners.set(node, onVisibility)
  observer.observe(node)
  return () => {
    observer.unobserve(node)
    visibilityListeners.delete(node)
    if (visibilityListeners.size === 0) {
      observer.disconnect()
      visibilityObserver = undefined
    }
  }
}

// One surface type per frame. Identical tiles can share the library's cached map.
// Do the synchronous canvas work after paint, not in the first layout commit.
const pending = new Map<Surface, Set<() => void>>()
let scheduled = false

function scheduleBinding() {
  if (scheduled || !pending.size) return
  scheduled = true
  requestAnimationFrame(() => {
    window.setTimeout(() => {
      scheduled = false
      const surface = pending.keys().next().value
      if (!surface) return
      const batch = pending.get(surface)!
      pending.delete(surface)
      batch.forEach(bind => bind())
      scheduleBinding()
    }, 0)
  })
}

function queueBinding(surface: Surface, bind: () => void) {
  const batch = pending.get(surface) ?? new Set<() => void>()
  pending.set(surface, batch)
  batch.add(bind)
  scheduleBinding()
  return () => {
    batch.delete(bind)
    if (!batch.size && pending.get(surface) === batch) pending.delete(surface)
  }
}

const LiquidSurface = memo(function LiquidSurface({ surface, ...props }: ComponentProps<Binding> & { surface: Surface }) {
  const [Binding, setBinding] = useState<Binding>()
  useEffect(() => {
    let mounted = true
    let cancel: (() => void) | undefined
    // Frosted is already painted, so there is no Suspense fallback to reveal.
    void loadBinding().then(({ default: component }) => {
      if (mounted) cancel = queueBinding(surface, () => setBinding(() => component))
    }, () => { /* Keep the original Frosted surface on a chunk failure. */ })
    return () => { mounted = false; cancel?.() }
  }, [surface])
  return Binding ? <Binding {...props} /> : null
})

export function useStartSurface(surface: Surface, eligible = true) {
  const { startMaterial } = useStartPreferences()
  const enabled = eligible && startMaterial === 'liquid'
  const transparent = eligible && startMaterial === 'transparent'
  const [node, setNode] = useState<HTMLElement | null>(null)
  const [visibleNode, setVisibleNode] = useState<HTMLElement | null>(null)
  const [readyNode, setReadyNode] = useState<HTMLElement | null>(null)
  const visible = enabled && node !== null && visibleNode === node
  const ready = visible && readyNode === node

  useEffect(() => {
    if (!enabled || !node || typeof IntersectionObserver === 'undefined') return
    const stop = observeSurface(node, inView => setVisibleNode(inView ? node : null))
    return () => {
      stop()
      setVisibleNode(null)
    }
  }, [enabled, node])

  return {
    enabled,
    ready,
    transparent,
    props: {
      ref: enabled ? setNode : undefined,
      'data-start-liquid': ready ? surface : undefined,
      'data-lg-material': ready ? 'clear' : undefined,
      'data-start-transparent': transparent ? surface : undefined,
    },
    className: ready ? `liquid-glass ${styles.surface}` : transparent ? styles.transparent : undefined,
    binding: visible && <LiquidSurface surface={surface} node={node} onReady={setReadyNode} />,
  }
}
