import type { ReactNode } from 'react'
import { Toast } from '@base-ui/react/toast'
import { CheckCircleIcon } from '@phosphor-icons/react/dist/ssr/CheckCircle'
import { InfoIcon } from '@phosphor-icons/react/dist/ssr/Info'
import { WarningCircleIcon } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { AnimatePresence, motion } from 'motion/react'
import { useStartMotion } from './motion'
import styles from './toast.module.scss'

const icons = { info: InfoIcon, success: CheckCircleIcon, error: WarningCircleIcon }
type ToastTone = keyof typeof icons

export function useStartToast() {
  const { add } = Toast.useToastManager()
  return (title: string, tone: ToastTone = 'info') => add({ title, type: tone })
}

export function StartToastProvider({ children }: { children: ReactNode }) {
  return <Toast.Provider timeout={4000} limit={3}>{children}<ToastViewport /></Toast.Provider>
}

function ToastViewport() {
  const { toasts } = Toast.useToastManager()
  const transition = useStartMotion(0.22)
  return <Toast.Portal><Toast.Viewport className={styles.viewport}>
    <AnimatePresence initial={false}>
      {toasts.map(toast => {
        const Icon = icons[toast.type as ToastTone] ?? icons.info
        return <Toast.Root key={toast.id} toast={toast} swipeDirection={[]} className={styles.toast}
          render={<motion.div layout="position" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={transition} />}>
          <Toast.Content className={styles.content}>
            <Icon size={17} aria-hidden="true" /><Toast.Title />
          </Toast.Content>
        </Toast.Root>
      })}
    </AnimatePresence>
  </Toast.Viewport></Toast.Portal>
}
