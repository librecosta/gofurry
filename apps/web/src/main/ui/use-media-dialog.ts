import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

// Keep the same media node in the top layer so playback and protected Blob URLs survive mode changes.
export function useMediaDialog(strip?: RefObject<HTMLUListElement | null>) {
  const viewer = useRef<HTMLDialogElement>(null)
  const [cinema, setCinema] = useState(false)
  const [web, setWeb] = useState(false)
  const restore = useRef<{ target: HTMLElement; top: number } | null>(null)
  const modal = cinema || web
  useLayoutEffect(() => {
    // After changing media the opener may be gone. Wait for the strip to be visible again.
    const saved = restore.current
    if (modal || !saved) return
    restore.current = null
    const target = saved.target.isConnected
      ? saved.target
      : strip?.current?.querySelector<HTMLElement>('[aria-current]')
    target?.focus({ preventScroll: true })
    window.scrollTo({ top: saved.top, behavior: 'instant' })
  }, [modal])

  function showViewer(theater: boolean, fullscreen: boolean) {
    const dialog = viewer.current!
    if (!theater && !fullscreen) {
      dialog.close()
      dialog.open = true
    } else if (!modal) {
      // Move the existing player to the top layer without replacing the media.
      const target = document.activeElement as HTMLElement
      restore.current = { target, top: window.scrollY }
      dialog.open = false
      dialog.showModal()
      target.focus({ preventScroll: true })
    }
    setCinema(theater)
    setWeb(fullscreen)
  }

  function toggleWeb() {
    showViewer(cinema, !web)
  }

  function toggleCinema() {
    showViewer(web || !cinema, false)
  }

  return { viewer, modal, cinema, web, toggleWeb, toggleCinema }
}
