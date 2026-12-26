import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { Button, IconButton } from '../actions/Actions'
import { FeedbackIcon, type FeedbackTone } from './FeedbackIcon'
import styles from './Feedback.module.scss'

export type InlineNoticeProps = {
  tone?: Exclude<FeedbackTone, 'loading'>
  variant?: 'plain' | 'subtle'
  title?: string
  children: string
  icon?: boolean
  live?: 'polite' | 'assertive'
  action?: { label: string; onClick: () => void; pending?: boolean }
  close?: { label: string; onClick: () => void }
}

export function InlineNotice({
  tone = 'info',
  variant = 'plain',
  title,
  children,
  icon = true,
  live,
  action,
  close,
}: InlineNoticeProps) {
  return (
    <div className={styles.notice} data-tone={tone} data-variant={variant}>
      {icon && <FeedbackIcon tone={tone} />}
      <div className={styles.message} role={live === 'assertive' ? 'alert' : live ? 'status' : undefined}>
        {title && <strong>{title}</strong>}
        {children}
      </div>
      {action && (
        <Button
          className={styles.action}
          variant="ghost"
          size="sm"
          loading={action.pending}
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      )}
      {close && (
        <IconButton aria-label={close.label} size="xs" onClick={close.onClick}>
          <XIcon />
        </IconButton>
      )}
    </div>
  )
}
