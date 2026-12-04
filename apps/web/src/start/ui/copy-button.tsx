import { useState, type ReactNode } from 'react'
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
  const [status, setStatus] = useState<'copied' | 'failed'>()
  const [busy, setBusy] = useState(false)
  const message = status ? m[status] : ''
  const Icon = status === 'copied' ? CheckIcon : status === 'failed' ? WarningCircleIcon : CopyIcon
  const icon = <Icon size={17} aria-hidden="true" />

  async function copy() {
    setBusy(true)
    try {
      await navigator.clipboard.writeText(value)
      setStatus('copied')
    } catch {
      setStatus('failed')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <StartButton aria-label={label ?? m.result} aria-busy={busy} className={cx(!children && styles.icon, className)}
      disabled={disabled || !value} onClick={() => { if (!busy) void copy() }}>
      {children ? children(icon, message) : icon}
    </StartButton>
    <span role="status" className={styles.status}>{message}</span>
  </>
}
