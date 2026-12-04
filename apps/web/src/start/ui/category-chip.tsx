import type { ComponentProps } from 'react'
import { cx } from '../../styles/classes'
import { useStartSurface } from './start-material'
import styles from './category-chip.module.scss'

export function StartCategoryChip({ className, selected, ...props }: Omit<ComponentProps<'button'>, 'ref' | 'type' | 'aria-pressed'> & { selected: boolean }) {
  const glass = useStartSurface('category')
  return <>
    <button {...props} {...glass.props} type="button" aria-pressed={selected}
      className={cx(styles.chip, selected && styles.selected, glass.className, className)} />
    {glass.binding}
  </>
}
