import type { ComponentProps, ReactNode } from 'react'
import styles from './Layout.module.scss'

export function NavigationItem({
  icon,
  selected,
  children,
  ...props
}: ComponentProps<'a'> & {
  icon: ReactNode
  selected?: boolean
}) {
  return (
    <a {...props} aria-current={selected ? 'page' : undefined} className={styles.item}>
      {icon}
      <span>{children}</span>
    </a>
  )
}

export function PageHeader({ children }: { children: ReactNode }) {
  return <h1 className={styles.title}>{children}</h1>
}

export function Divider() {
  return <hr className={styles.divider} />
}
