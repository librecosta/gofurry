import { useEffect, useState, type MouseEvent } from 'react'
import {
  albumsPath,
  sharesPath,
  albumID,
  trashPath,
  galleryPath,
  isWorkspacePage,
  settingsSection,
} from './paths'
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

function route(visited = false) {
  const section = settingsSection(location.pathname)
  const page = section
    ? 'settings'
    : location.pathname === trashPath
      ? 'trash'
      : location.pathname === galleryPath ||
          location.pathname === albumsPath ||
          location.pathname === sharesPath ||
          !!albumID()
        ? 'gallery'
        : 'overview'
  return { path: location.pathname, page, section, visited: visited || page === 'gallery' } as const
}
export function useRoute() {
  const [current, setRoute] = useState(() => route())
  useEffect(() => {
    function read() {
      setRoute(previous => {
        const next = route(previous.visited)
        return next.path === previous.path && next.page === previous.page && next.section === previous.section
          ? previous
          : next
      })
    }
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])
  return current
}
