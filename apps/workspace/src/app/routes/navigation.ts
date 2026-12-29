import { useEffect, useState, type MouseEvent } from 'react'
import {
  albumsPath,
  sharesPath,
  albumID,
  trashPath,
  galleryPath,
  isWorkspacePage,
  isGuide,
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
  navigate(url)
}

export function navigate(url: string) {
  const dest = new URL(url, location.origin)
  if (dest.origin !== location.origin || !isWorkspacePage(dest.pathname) || dest.href === location.href)
    return
  const state = isGuide(dest.pathname)
    ? {
        source: isGuide(location.pathname)
          ? (history.state?.source ??
            (location.pathname.startsWith('/workspace/guide/gallery/') ? galleryPath : '/workspace/'))
          : location.pathname + location.search,
      }
    : null
  history.pushState(state, '', dest)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}

function route(visited = false) {
  const section = settingsSection(location.pathname)
  const page = section
    ? 'settings'
    : isGuide(location.pathname)
      ? 'guide'
      : location.pathname === trashPath
        ? 'trash'
        : location.pathname === galleryPath ||
            location.pathname === albumsPath ||
            location.pathname === sharesPath ||
            !!albumID()
          ? 'gallery'
          : 'overview'
  return {
    path: location.pathname + location.hash,
    page,
    section,
    visited: visited || page === 'gallery',
  } as const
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
