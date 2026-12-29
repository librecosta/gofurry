import type { ComponentPropsWithRef, ReactElement, ReactNode } from 'react'
import { ActionRow } from '../actions/ActionRow'
import { Divider } from './Divider'
import styles from './Card.module.scss'

type Container = ComponentPropsWithRef<'div'>

export type CardProps = Container & {
  size?: 'sm' | 'md' | 'lg'
  padding?: 'none'
  variant?: 'subtle' | 'surface' | 'outline'
  'data-surface'?: never
}

export function Card({ variant = 'subtle', size = 'md', padding, className, ...props }: CardProps) {
  return (
    <div
      {...props}
      data-variant={variant}
      data-surface={variant === 'outline' ? 'canvas' : variant}
      className={[styles.card, className].filter(Boolean).join(' ')}
      data-size={size}
      data-padding={padding}
    />
  )
}

export type CardHeaderProps = Omit<Container, 'title' | 'children'> & {
  title: ReactNode
  as?: 'h2' | 'h3' | 'h4'
  icon?: ReactElement
  description?: ReactNode
  actions?: ReactNode
}

export function CardHeader({
  title,
  as: Heading = 'h3',
  icon,
  description,
  actions,
  className,
  ...props
}: CardHeaderProps) {
  return (
    <div {...props} className={[styles.header, className].filter(Boolean).join(' ')}>
      <div className={styles.identity}>
        {icon && <span aria-hidden="true">{icon}</span>}
        <div>
          <Heading>{title}</Heading>
          {description != null && <div className={styles.caption}>{description}</div>}
        </div>
      </div>
      {actions && <ActionRow>{actions}</ActionRow>}
    </div>
  )
}

export type CardFooterProps = Container & { actions?: ReactNode; divider?: boolean }

export function CardFooter({ children, actions, divider, className, ...props }: CardFooterProps) {
  return (
    <div {...props} className={[styles.footer, className].filter(Boolean).join(' ')}>
      {divider && <Divider decorative subtle />}
      {children != null && <div className={styles.caption}>{children}</div>}
      {actions && <ActionRow className={styles.actions}>{actions}</ActionRow>}
    </div>
  )
}
