import { useEffect, useState, type MouseEvent } from 'react'
import { galleryPath, isWorkspacePage } from './paths'
export { overviewPath, galleryPath } from './paths'

export function follow(event: MouseEvent<HTMLAnchorElement>, close?: () => void) {
  if (
    !isWorkspacePage(location.pathname) ||
    event.button ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  )
    return
  event.preventDefault()
  const url = event.currentTarget.href
  close?.()
  if (url === location.href) return
  history.pushState(null, '', url)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}

export function useRoute() {
  const [route, setRoute] = useState(() => {
    const gallery = location.pathname === galleryPath
    return { gallery, visited: gallery }
  })
  useEffect(() => {
    function read() {
      const gallery = location.pathname === galleryPath
      setRoute(previous => (previous.gallery === gallery ? previous : { gallery, visited: true }))
    }
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])
  return route
}
