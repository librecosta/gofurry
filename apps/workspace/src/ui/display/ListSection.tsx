import { useId, type ReactNode } from 'react'
import styles from './ListSection.module.scss'

export type ListSectionProps = {
  title: string
  heading?: 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
  description?: string
  action?: ReactNode
  children: ReactNode
}

export function ListSection({
  title,
  heading: Heading = 'h3',
  description,
  action,
  children,
}: ListSectionProps) {
  const id = useId()
  return (
    <section className={styles.section} aria-labelledby={id}>
      <header>
        <div>
          <Heading id={id}>{title}</Heading>
          {description && <p>{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}
