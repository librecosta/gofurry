import { useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react'
import { corners, move, resize, type Corner, type Crop } from './crop'
import styles from './editor.module.scss'

type Props = {
  source: ImageBitmap
  crop: Crop
  onChange: (crop: Crop) => void
  selection: RefObject<HTMLDivElement | null>
  background: string
  disabled: boolean
  label: string
}

type Drag = { id: number; x: number; y: number; crop: Crop; corner?: Corner }

export function Selection({ source, crop, onChange, selection, background, label, disabled }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<Drag | null>(null)
  const { width, height } = source
  useLayoutEffect(() => {
    const view = canvas.current!
    const scale = Math.min(1, 1024 / Math.max(width, height))
    view.width = Math.max(1, Math.round(width * scale))
    view.height = Math.max(1, Math.round(height * scale))
    view.getContext('2d')!.drawImage(source, 0, 0, view.width, view.height)
    return () => { view.width = view.height = 0 }
  }, [source, width, height])

  return <div className={styles.image} data-checker={!background} style={{ '--ratio': width / height, backgroundColor: background || undefined } as CSSProperties}>
    <canvas ref={canvas} aria-hidden="true" />
    <div className={styles.selection} ref={selection} tabIndex={0} role="group" aria-label={label}
      style={{ left: 100 * crop.x / width + '%', top: 100 * crop.y / height + '%',
        width: 100 * crop.size / width + '%', height: 100 * crop.size / height + '%' }}
      onPointerDown={e => {
        if (disabled || drag.current || e.button !== 0 || !e.isPrimary) return
        e.currentTarget.setPointerCapture(e.pointerId)
        const corner = (e.target as HTMLElement).dataset.corner as Corner | undefined
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, corner, crop }
      }}
      onPointerMove={e => {
        const start = drag.current
        if (!start || e.pointerId !== start.id || disabled) return
        const rect = canvas.current!.getBoundingClientRect()
        const dx = (e.clientX - start.x) * width / rect.width
        const dy = (e.clientY - start.y) * height / rect.height
        onChange(start.corner ? resize(source, start.crop, start.corner, dx, dy, rect.width / width)
          : move(source, start.crop, dx, dy))
      }}
      onLostPointerCapture={() => { drag.current = null }}
      onKeyDown={e => {
        if (disabled || e.metaKey || e.ctrlKey || e.altKey) return
        const scale = canvas.current!.getBoundingClientRect().width / width
        const step = e.shiftKey ? 10 : 1
        switch (e.key) {
          case 'ArrowLeft': onChange(move(source, crop, -step, 0)); break
          case 'ArrowRight': onChange(move(source, crop, step, 0)); break
          case 'ArrowUp': onChange(move(source, crop, 0, -step)); break
          case 'ArrowDown': onChange(move(source, crop, 0, step)); break
          case '+': case '=': case '-': case '_': {
            const delta = Math.ceil(step / scale) * (e.key === '-' || e.key === '_' ? -1 : 1)
            const next = resize(source, { ...crop, x: 0, y: 0 }, 'se', delta, delta, scale)
            const adjust = (crop.size - next.size) / 2
            onChange(move(source, { ...crop, size: next.size }, adjust, adjust))
            break
          }
          default: return
        }
        e.preventDefault()
      }}>
      {corners.map(corner => <span data-corner={corner} key={corner} />)}
    </div>
  </div>
}
