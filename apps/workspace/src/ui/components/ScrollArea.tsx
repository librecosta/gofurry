import { ScrollArea as Base } from '@base-ui/react/scroll-area'
import type { ReactNode, Ref } from 'react'
import styles from './ScrollArea.module.scss'

type Props = {
  children: ReactNode
  label: string
  axis?: 'vertical' | 'horizontal' | 'both'
  className?: string
} & ({ as?: 'div' | 'tree'; ref?: Ref<HTMLDivElement> } | { as: 'nav'; ref?: Ref<HTMLElement> })

// The forwarded ref is the native scrolling element. Base UI measures overflow and owns pointer capture.
export function ScrollArea({ children, label, axis = 'vertical', className, ref, as }: Props) {
  return (
    <Base.Root className={[styles.root, className].filter(Boolean).join(' ')} data-axis={axis}>
      <Base.Viewport
        ref={as === 'nav' ? undefined : ref}
        aria-label={label}
        render={as === 'nav' ? <nav ref={ref} data-sidebar-scroll="" /> : undefined}
        role={as === 'nav' ? undefined : as === 'tree' ? 'tree' : 'region'}
        {...(as === 'tree' && { tabIndex: -1 })}
        className={styles.viewport}
        style={{
          overflowX: axis === 'vertical' ? 'hidden' : 'auto',
          overflowY: axis === 'horizontal' ? 'hidden' : 'auto',
        }}
      >
        <Base.Content style={{ minWidth: axis === 'vertical' ? 0 : 'fit-content' }}>{children}</Base.Content>
      </Base.Viewport>
      {(['vertical', 'horizontal'] as const).map(direction =>
        axis === direction || axis === 'both' ? (
          <Base.Scrollbar key={direction} orientation={direction} className={styles.track}>
            <Base.Thumb className={styles.thumb} />
          </Base.Scrollbar>
        ) : null,
      )}
      {axis === 'both' && <Base.Corner />}
    </Base.Root>
  )
}
