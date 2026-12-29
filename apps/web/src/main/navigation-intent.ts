import { useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { navigationPreferences } from './navigation-cache'
import { isPublicID } from '../catalog/public-path'

function destination(link: HTMLAnchorElement) {
  if (link.origin !== location.origin || link.target || link.hasAttribute('download') || link.relList.contains('sponsored') ||
      link.search || link.hash || link.pathname === location.pathname) return
  const path = link.pathname.replace(/^\/zh(?=\/|$)/, '') || '/'
  if (/^\/(?:about|advertising|contact|legal|privacy|terms|games\/(?:calendar|collections)|(?:games|sites)(?:\/directory|\/yearbook\/\d{4})?)?$/.test(path)) return link.pathname
  if (/^\/(?:games|sites)\/yearbook$/.test(path)) return link.pathname + '/' + new Date().getUTCFullYear()
  const detail = /^\/(?:games(?:\/collections)?|sites)\/([^/]+)\/[a-z0-9-]+$/.exec(path)
  if (detail && isPublicID(detail[1])) return link.pathname
}

export function useNavigationIntent() {
  const router = useRouter()
  useEffect(() => {
    const { navigation } = router.options.context
    const pending = new Set<string>()
    const attempts: number[] = []
    let timer: number | undefined
    function cancel() {
      window.clearTimeout(timer)
    }
    function schedule(event: PointerEvent | FocusEvent) {
      const link = event.target instanceof Element ? event.target.closest('a') : null
      if (!(link instanceof HTMLAnchorElement) || (event.relatedTarget instanceof Node && link.contains(event.relatedTarget))) return
      cancel()
      if ('pointerType' in event ? event.pointerType !== 'mouse' || event.buttons : !link.matches(':focus-visible')) return
      const path = destination(link)
      if (!path) return
      timer = window.setTimeout(async () => {
        const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
        if (document.hidden || !link.isConnected || connection?.saveData || connection?.effectiveType?.endsWith('2g') ||
          router.state.isLoading || !navigation.preload || !navigationPreferences(navigation.current?.(), path)) return
        const now = Date.now()
        while (attempts.length && now - attempts[0] >= 10_000) attempts.shift()
        if (pending.has(path) || pending.size >= 2 || attempts.length >= 8) return
        attempts.push(now)
        pending.add(path)
        try {
          await navigation.preload(path)
        } catch {
          // Navigation owns error handling and can retry a failed speculative read.
        } finally {
          pending.delete(path)
        }
      }, 140)
    }
    function leave(event: PointerEvent | FocusEvent) {
      const link = event.target instanceof Element ? event.target.closest('a') : null
      if (link && !(event.relatedTarget instanceof Node && link.contains(event.relatedTarget))) cancel()
    }
    document.addEventListener('pointerover', schedule)
    document.addEventListener('pointerout', leave)
    document.addEventListener('focusin', schedule)
    document.addEventListener('focusout', leave)
    const unsubscribe = router.subscribe('onBeforeNavigate', cancel)
    return () => {
      cancel()
      unsubscribe()
      document.removeEventListener('pointerover', schedule)
      document.removeEventListener('pointerout', leave)
      document.removeEventListener('focusin', schedule)
      document.removeEventListener('focusout', leave)
    }
  }, [router])
}
