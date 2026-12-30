import { useEffect, useState } from 'react'
import type { Game } from '../games/data'
import type { Locale } from '../locale-path'

export type Delivery = {
  placement: string
  campaign_id: string
  creative_id: string
  format: 'portrait' | 'compact' | 'wide' | 'content'
  title: string
  summary?: string
  target?: string
  image?: string
  still?: string
  game?: Game
}

export function useAdDelivery(locale: Locale, placements: string) {
  const key = new URLSearchParams({ locale, placements }).toString()
  const [result, setResult] = useState<{ key: string; items: Delivery[] }>()
  useEffect(() => {
    if (!placements) return
    const abort = new AbortController()
    // Skip effects already disposed during the same mount (including Strict Mode).
    queueMicrotask(() => {
      if (abort.signal.aborted) return
      void fetch('/api/v1/advertising?' + key, { signal: abort.signal }).then(async response => {
        if (!response.ok) return
        const items = await response.json() as Delivery[]
        if (!abort.signal.aborted) setResult({ key, items })
      }).catch(() => undefined)
    })
    return () => abort.abort()
  }, [key, placements])
  return result?.key === key ? result.items : []
}

function event(delivery: Delivery, type: 'impression' | 'click') {
  void fetch('/api/v1/advertising/interactions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ placement: delivery.placement, campaign_id: delivery.campaign_id, creative_id: delivery.creative_id, type }),
  }).catch(() => undefined)
}

export function adClick(delivery: Delivery | undefined, button: number) {
  if (delivery && (button === 0 || button === 1)) event(delivery, 'click')
}

export function useAdExposure(delivery: Delivery | undefined, element: HTMLElement | null, active: boolean) {
  useEffect(() => {
    if (!delivery || !element || !active) return
    let eligible = false
    let counted = false
    let timer: number | undefined
    function evaluate() {
      window.clearTimeout(timer)
      if (eligible && !counted && !document.hidden) timer = window.setTimeout(() => {
        if (!document.hidden && eligible) {
          counted = true
          event(delivery!, 'impression')
        }
      }, 1000)
    }
    const observer = new IntersectionObserver(entries => {
      eligible = entries[entries.length - 1]!.intersectionRatio >= .5
      evaluate()
    }, { threshold: [.5] })
    observer.observe(element)
    document.addEventListener('visibilitychange', evaluate)
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
      document.removeEventListener('visibilitychange', evaluate)
    }
  }, [delivery, element, active])
}
