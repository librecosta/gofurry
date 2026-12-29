import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { IconButton } from '../actions/Actions'
import styles from './Tabs.module.scss'

export type StripProps = {
  variant?: 'underline' | 'soft'
  scrollLabels?: { previous: string; next: string }
}

function reveal(view: HTMLElement, item: HTMLElement) {
  const box = view.getBoundingClientRect()
  const target = item.getBoundingClientRect()
  if (target.left < box.left) view.scrollLeft += target.left - box.left
  else if (target.right > box.right)
    view.scrollLeft += Math.min(target.right - box.right, target.left - box.left)
}

// Both links and tabs use the same in-flow track. Its natural width never
// depends on the presence of the scroll buttons.
export function TabStrip({
  variant = 'underline',
  scrollLabels,
  children,
}: StripProps & { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const focused = useRef<HTMLElement | null>(null)
  const [edges, setEdges] = useState({ overflow: false, left: false, right: false })

  useLayoutEffect(() => {
    const outer = frame.current!
    const view = viewport.current!
    const track = view.firstElementChild as HTMLElement
    const line = track.querySelector<HTMLElement>('[data-indicator]')!
    let previous: HTMLElement | null = null

    function checkEdges() {
      const bounds = view.getBoundingClientRect()
      const content = track.getBoundingClientRect()
      const overflow = content.width > outer.getBoundingClientRect().width + 0.5
      const left = content.left < bounds.left - 0.75
      const right = content.right > bounds.right + 0.75
      setEdges(last =>
        last.overflow === overflow && last.left === left && last.right === right
          ? last
          : { overflow, left, right },
      )
    }

    function layout() {
      const active = track.querySelector<HTMLElement>('[aria-selected="true"], [aria-current="page"]')
      const changed = previous !== active
      const animate = changed && previous?.isConnected
      previous = active
      if (focused.current && !focused.current.isConnected) {
        focused.current = null
        if (document.activeElement === document.body) {
          const fallback =
            active ?? track.querySelector<HTMLElement>('a[href], [role=tab]:not([aria-disabled=true])')
          fallback?.focus({ preventScroll: true })
        }
      }
      if (active) {
        const box = active.getBoundingClientRect()
        const left = box.left - track.getBoundingClientRect().left + 'px'
        const width = box.width + 'px'
        if (
          line.style.getPropertyValue('--tab-left') !== left ||
          line.style.getPropertyValue('--tab-width') !== width
        ) {
          line.style.transitionProperty = animate ? '' : 'none'
          line.style.setProperty('--tab-left', left)
          line.style.setProperty('--tab-width', width)
        }
        line.hidden = false
      } else line.hidden = true
      const target = changed ? active : (focused.current ?? active)
      if (target) reveal(view, target)
      checkEdges()
    }

    const resize = new ResizeObserver(layout)
    function observe() {
      resize.disconnect()
      resize.observe(outer)
      resize.observe(view)
      resize.observe(track)
      for (const item of track.children) if (item !== line) resize.observe(item)
      layout()
    }
    // Uncontrolled Base UI tabs can change selection without rendering TabStrip.
    const changes = new MutationObserver(records => {
      if (records.some(r => r.type === 'childList' && r.target === track)) observe()
      else layout()
    })
    changes.observe(track, {
      subtree: true,
      childList: true,
      attributeFilter: ['aria-selected', 'aria-current'],
    })
    observe()
    view.addEventListener('scroll', checkEdges)
    return () => {
      changes.disconnect()
      resize.disconnect()
      view.removeEventListener('scroll', checkEdges)
    }
  }, [])

  function scroll(direction: number) {
    const view = viewport.current!
    view.scrollLeft += direction * view.clientWidth * 0.8
  }
  return (
    <div className={styles.strip} data-variant={variant} ref={frame}>
      {edges.overflow && (
        <IconButton
          className={styles.arrow}
          size="sm"
          tabIndex={-1}
          aria-label={scrollLabels?.previous ?? 'Scroll left'}
          disabled={!edges.left}
          onClick={() => scroll(-1)}
        >
          <CaretLeftIcon />
        </IconButton>
      )}
      <div
        ref={viewport}
        className={styles.viewport}
        onFocus={e => {
          focused.current = e.target
          reveal(e.currentTarget, e.target)
        }}
        onBlur={e => {
          if (e.relatedTarget || e.target.isConnected) focused.current = null
        }}
      >
        {children}
      </div>
      {edges.overflow && (
        <IconButton
          className={styles.arrow}
          size="sm"
          tabIndex={-1}
          aria-label={scrollLabels?.next ?? 'Scroll right'}
          disabled={!edges.right}
          onClick={() => scroll(1)}
        >
          <CaretRightIcon />
        </IconButton>
      )}
    </div>
  )
}
