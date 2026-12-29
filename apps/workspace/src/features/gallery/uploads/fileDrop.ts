import { useEffect, useRef, useState, type DragEvent } from 'react'

export const accepts =
  'image/jpeg,image/png,image/webp,image/avif,image/gif,image/apng,image/heic,image/heif,image/bmp,.jfif,.heif,.heic,.apng'
const imageType = (type: string) =>
  !type || type === 'application/octet-stream' || accepts.split(',').includes(type)

// Protected drags may expose types but no File objects. A browser can offer
// both a real file and a URI. Never read strings or fetch the URI.
function candidate(data: DataTransfer) {
  const files = Array.from(data.items).filter(item => item.kind === 'file')
  return files.length ? files.some(file => imageType(file.type)) : data.types.includes('Files')
}
export function useFileDrop(enabled: boolean, receive: (files: File[]) => void, blocked = false) {
  const [over, setOver] = useState(false)
  const entered = useRef<EventTarget | null>(null)
  function clear() {
    entered.current = null
    setOver(false)
  }
  useEffect(() => {
    if (!enabled || blocked) clear()
    if (!enabled) return
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clear()
    }
    function outside(event: globalThis.DragEvent) {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
      if (event.type === 'drop') clear()
    }
    // Even while the initial folder query is loading, prevent the browser
    // from navigating to an unhandled file outside the drop zone.
    window.addEventListener('keydown', escape)
    window.addEventListener('dragover', outside)
    window.addEventListener('drop', outside)
    window.addEventListener('dragend', clear)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('dragover', outside)
      window.removeEventListener('drop', outside)
      window.removeEventListener('dragend', clear)
      window.removeEventListener('blur', clear)
    }
  }, [enabled, blocked])
  function hover(e: DragEvent) {
    if (!enabled) return
    const data = e.dataTransfer
    if (!data.types.includes('Files') && !data.types.includes('text/uri-list')) return
    e.stopPropagation()
    e.preventDefault()
    entered.current = e.target
    const ok = !blocked && candidate(data)
    data.dropEffect = ok ? 'copy' : 'none'
    setOver(ok)
  }
  return {
    over: enabled && !blocked && over,
    handlers: {
      onDragEnter: hover,
      onDragOver: hover,
      onDragLeave(e: DragEvent) {
        if (!enabled) return
        e.stopPropagation()
        if (
          e.target !== entered.current ||
          (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))
        )
          return
        clear()
      },
      onDrop(e: DragEvent) {
        if (!enabled) return
        if (
          !e.dataTransfer.files.length &&
          !e.dataTransfer.types.includes('text/uri-list') &&
          !e.dataTransfer.types.includes('Files')
        )
          return
        e.preventDefault()
        e.stopPropagation()
        clear()
        const files = Array.from(e.dataTransfer.files)
        if (!blocked && files.some(file => imageType(file.type))) receive(files)
      },
    },
  }
}
