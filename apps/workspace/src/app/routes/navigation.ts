import { resolveArticle } from '../../features/guide/registry'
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
            (resolveArticle(location.pathname)?.product === 'gallery' ? galleryPath : '/workspace/'))
          : location.pathname + location.search,
      }
    : null
  history.pushState(state, '', dest)
  window.dispatchEvent(new PopStateEvent('popstate'))
  window.scrollTo(0, 0)
}

function route(path: string, hash: string) {
  const section = settingsSection(path)
  const page = section
    ? 'settings'
    : isGuide(path)
      ? 'guide'
      : path === trashPath
        ? 'trash'
        : path === galleryPath || path === albumsPath || path === sharesPath || !!albumID(path)
          ? 'gallery'
          : 'overview'
  return {
    path,
    hash,
    page,
    section,
  } as const
}
export function useRoute(initialPath: string) {
  const [current, setRoute] = useState(() =>
    route(initialPath, typeof location === 'undefined' ? '' : location.hash),
  )
  useEffect(() => {
    function read() {
      setRoute(previous => {
        const next = route(location.pathname, location.hash)
        return next.path === previous.path && next.hash === previous.hash ? previous : next
      })
    }
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])
  return current
}
