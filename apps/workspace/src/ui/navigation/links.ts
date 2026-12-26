import type { MouseEvent, ReactElement } from 'react'

export type Destination = {
  id: string
  label: string
  icon?: ReactElement
  href?: string
  target?: string
  download?: string | boolean
}

export type Navigate = (id: string, href: string) => void

// Preserve native link gestures even when the caller handles in-app routes.
export function follow(event: MouseEvent<HTMLAnchorElement>, id: string, navigate?: Navigate) {
  const link = event.currentTarget
  if (
    !navigate ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey ||
    link.hasAttribute('download') ||
    (link.target && link.target !== '_self') ||
    link.origin !== location.origin
  )
    return
  event.preventDefault()
  navigate(id, link.href)
}
