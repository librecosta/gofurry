import type { ReactNode } from 'react'
import { useCopy } from '../../use-copy'
import { CheckIcon } from '@phosphor-icons/react/dist/ssr/Check'
import { CopyIcon } from '@phosphor-icons/react/dist/ssr/Copy'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { useStartMessages } from '../messages'
import { cx } from '../../styles/classes'
import { StartButton } from './controls'
import styles from './copy-button.module.scss'

export function CopyButton({ value, label, className, disabled, children }: {
  value: string; label?: string; className?: string; disabled?: boolean
  children?: (icon: ReactNode, message: string) => ReactNode
}) {
  const m = useStartMessages().copy
  const { status, busy, copy } = useCopy(value)
  const message = status ? m[status] : ''
  const Icon = status === 'copied' ? CheckIcon : status === 'failed' ? WarningCircleIcon : CopyIcon
  const icon = <Icon size={17} aria-hidden="true" />

  return <>
    <StartButton aria-label={label ?? m.result} aria-busy={busy} className={cx(!children && styles.icon, className)}
      disabled={disabled || !value} onClick={copy}>
      {children ? children(icon, message) : icon}
    </StartButton>
    <span role="status" className={styles.status}>{message}</span>
  </>
}
