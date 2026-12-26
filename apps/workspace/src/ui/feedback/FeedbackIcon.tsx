import { CheckCircleIcon } from '@phosphor-icons/react/dist/csr/CheckCircle'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { WarningIcon } from '@phosphor-icons/react/dist/csr/Warning'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/csr/WarningCircle'
import actions from '../actions/Actions.module.scss'
import styles from './Feedback.module.scss'

const icons = {
  success: CheckCircleIcon,
  info: InfoIcon,
  warning: WarningIcon,
  error: WarningCircleIcon,
  loading: CircleNotchIcon,
}

export type FeedbackTone = keyof typeof icons

export function FeedbackIcon({ tone }: { tone: FeedbackTone }) {
  const Icon = icons[tone]
  return (
    <Icon
      aria-hidden="true"
      className={tone === 'loading' ? styles.icon + ' ' + actions.spinner : styles.icon}
    />
  )
}
