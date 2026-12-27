import { CheckCircleIcon } from '@phosphor-icons/react/dist/csr/CheckCircle'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple'
import { WarningIcon } from '@phosphor-icons/react/dist/csr/Warning'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/csr/WarningCircle'
import type { ReactElement, ReactNode } from 'react'
import { ActionRow } from '../actions/ActionRow'
import styles from './States.module.scss'

type Content = {
  title: string
  description?: string
  heading?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'p'
  actions?: ReactNode
  live?: 'polite' | 'assertive'
}

const results = {
  success: CheckCircleIcon,
  info: InfoIcon,
  warning: WarningIcon,
  error: WarningCircleIcon,
  restricted: LockSimpleIcon,
}
export type ResultStateProps = Content & { tone: keyof typeof results }
export type ErrorStateProps = Content & { icon?: ReactElement }
export type EmptyStateProps = Content &
  (
    | { variant?: 'standard' | 'compact'; icon?: ReactElement }
    | { variant: 'illustrated'; illustration: ReactElement }
  )

type LayoutProps = Content & {
  media?: ReactElement
  variant?: EmptyStateProps['variant'] | 'result'
  tone?: ResultStateProps['tone']
}

function StateLayout({
  media,
  title,
  description,
  actions,
  variant = 'standard',
  tone,
  heading: Heading = 'h3',
  live,
}: LayoutProps) {
  return (
    <div className={styles.state} data-variant={variant} data-tone={tone}>
      {media && (
        <div className={styles.media} aria-hidden="true">
          {media}
        </div>
      )}
      <div className={styles.copy} role={live === 'assertive' ? 'alert' : live ? 'status' : undefined}>
        <Heading className={styles.title}>{title}</Heading>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {actions && <ActionRow className={styles.actions}>{actions}</ActionRow>}
    </div>
  )
}

export function EmptyState(props: EmptyStateProps) {
  return <StateLayout {...props} media={props.variant === 'illustrated' ? props.illustration : props.icon} />
}

export function ErrorState({ icon = <WarningCircleIcon weight="regular" />, ...content }: ErrorStateProps) {
  return <StateLayout {...content} media={icon} />
}

export function ResultState({ tone, ...content }: ResultStateProps) {
  const Icon = results[tone]
  return <StateLayout {...content} variant="result" tone={tone} media={<Icon weight="regular" />} />
}
