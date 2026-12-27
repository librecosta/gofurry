import { CheckCircleIcon } from '@phosphor-icons/react/dist/csr/CheckCircle'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { WarningIcon } from '@phosphor-icons/react/dist/csr/Warning'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/csr/WarningCircle'
import { Spinner } from './Loading'
import styles from './Feedback.module.scss'

const icons = {
  success: CheckCircleIcon,
  info: InfoIcon,
  warning: WarningIcon,
  error: WarningCircleIcon,
}

export type FeedbackTone = keyof typeof icons | 'loading'

export function FeedbackIcon({ tone }: { tone: FeedbackTone }) {
  if (tone === 'loading') return <Spinner color="currentColor" className={styles.icon} />
  const Icon = icons[tone]
  return <Icon aria-hidden="true" className={styles.icon} />
}
