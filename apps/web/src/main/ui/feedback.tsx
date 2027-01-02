import { useEffect, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { Progress as BaseProgress } from '@base-ui/react/progress'
import { CheckCircleIcon } from '@phosphor-icons/react/dist/ssr/CheckCircle'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/ssr/CircleNotch'
import { InfoIcon } from '@phosphor-icons/react/dist/ssr/Info'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr/MagnifyingGlass'
import { WarningIcon } from '@phosphor-icons/react/dist/ssr/Warning'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { cx } from '../../styles/classes'
import styles from './feedback.module.scss'

export const feedbackIcons = {
  success: CheckCircleIcon,
  info: InfoIcon,
  warning: WarningIcon,
  danger: WarningCircleIcon,
  neutral: InfoIcon,
}
export type FeedbackTone = keyof typeof feedbackIcons

export function InlineNotice({ children }: { children: ReactNode }) {
  return <p className={styles.notice}>{children}</p>
}

export function Alert({ tone = 'neutral', children, live }: {
  tone?: FeedbackTone; children: ReactNode; live?: 'polite' | 'assertive'
}) {
  const Icon = feedbackIcons[tone]
  return <div className={cx(styles.tone, styles.alert)} data-tone={tone} role={live === 'assertive' ? 'alert' : live && 'status'}>
    <Icon size={18} aria-hidden="true" />
    <div>{children}</div>
  </div>
}

export function Progress({ label, value, showPercentage = false, valueText }: { label: string; value: number; showPercentage?: boolean; valueText?: string }) {
  return <BaseProgress.Root value={value} className={styles.progress}>
    <div className={styles.progressCaption}>
      <BaseProgress.Label>{label}</BaseProgress.Label>
      {valueText ? <span className={styles.progressValue}>{valueText}</span> : showPercentage && <BaseProgress.Value className={styles.progressValue} aria-hidden="true" />}
    </div>
    <BaseProgress.Track className={styles.progressTrack}><BaseProgress.Indicator className={styles.progressFill} /></BaseProgress.Track>
  </BaseProgress.Root>
}

export function Spinner({ size = 16, label }: { size?: 16 | 20 | 24; label?: string }) {
  return <CircleNotchIcon size={size} className={styles.spinner} role={label ? 'status' : undefined} aria-label={label} aria-hidden={!label || undefined} />
}

export function BrandLoader({ label, className }: { label: string; className?: string }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const delay = setTimeout(() => setVisible(true), 200)
    return () => clearTimeout(delay)
  }, [])
  return visible ? <span className={cx(styles.brandLoader, className)} role="status" aria-label={label} /> : null
}

export function LoadingRegion({ label }: { label: string }) {
  return <div className={styles.loadingRegion} aria-busy="true"><Spinner size={24} label={label} /></div>
}

export function Skeleton({ className, ...props }: Pick<ComponentPropsWithoutRef<'span'>, 'className' | 'style'>) {
  return <span {...props} className={cx(styles.skeleton, className)} aria-hidden="true" />
}

type StateProps = {
  title: string
  description?: string
  action?: ReactNode
  icon?: ReactNode
  heading?: 'h1' | 'h3' | 'p'
  className?: string
}

export function EmptyState(props: StateProps) { return <State {...props} /> }

export function ErrorState(props: StateProps) { return <State {...props} error /> }

function State({ title, description, action, icon, heading: Heading = 'h3', className, error }: StateProps & { error?: boolean }) {
  const Icon = error ? WarningCircleIcon : MagnifyingGlassIcon
  return <div className={cx(styles.state, className)} data-error={error || undefined}>
    {icon ?? <Icon size={24} aria-hidden="true" />}
    <Heading className={styles.stateTitle}>{title}</Heading>
    {description && <p>{description}</p>}
    {action && <div className={styles.stateAction}>{action}</div>}
  </div>
}
