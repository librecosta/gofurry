import { useEffect, useState, type MouseEvent } from 'react'
import { galleryPath } from './paths'
export { overviewPath, galleryPath } from './paths'

export function follow(event: MouseEvent<HTMLAnchorElement>, close?: () => void) {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  const url = event.currentTarget.href
  close?.()
  if (url === location.href) return
  history.pushState(null, '', url)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}

export function useRoute() {
  const [gallery, setGallery] = useState(() => location.pathname === galleryPath)
  useEffect(() => {
    const read = () => setGallery(location.pathname === galleryPath)
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])
  return gallery
}
