import type { ReactNode } from 'react'
import { Toast as BaseToast, type ToastObject } from '@base-ui/react/toast'
import { XIcon } from '@phosphor-icons/react/dist/ssr/X'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { cx } from '../../styles/classes'
import { Button, IconButton } from './actions'
import { feedbackIcons, type FeedbackTone } from './feedback'
import { useOverlayMotion } from './overlay-motion'
import surface from './overlays.module.scss'
import styles from './feedback.module.scss'

type ToastData = { tone: FeedbackTone }

export function useToast() {
  const { add, close } = BaseToast.useToastManager<ToastData>()
  return ({ title, description, tone = 'neutral', action }: {
    title: string; description?: string; tone?: FeedbackTone; action?: { label: string; onClick: () => void }
  }) => {
    const id = add({ title, description, data: { tone }, actionProps: action && {
      children: action.label,
      onClick: () => { action.onClick(); close(id) },
    } })
    return id
  }
}

export function ToastProvider({ children, closeLabel = 'Dismiss notification' }: { children: ReactNode; closeLabel?: string }) {
  return <BaseToast.Provider timeout={4000} limit={3}>
    {children}
    <ToastViewport closeLabel={closeLabel} />
  </BaseToast.Provider>
}

function ToastViewport({ closeLabel }: { closeLabel: string }) {
  const { toasts } = BaseToast.useToastManager<ToastData>()
  return <BaseToast.Portal>
    <BaseToast.Viewport className={styles.toastViewport}>
      <AnimatePresence initial={false}>
        {toasts.map(toast => <ToastCard key={toast.id} toast={toast} closeLabel={closeLabel} />)}
      </AnimatePresence>
    </BaseToast.Viewport>
  </BaseToast.Portal>
}

function ToastCard({ toast, closeLabel }: { toast: ToastObject<ToastData>; closeLabel: string }) {
  const present = useIsPresent()
  const animation = useOverlayMotion()
  const tone = toast.data?.tone ?? 'neutral'
  const Icon = feedbackIcons[tone]
  return <BaseToast.Root toast={toast} swipeDirection={[]} data-tone={tone} inert={!present}
    className={cx(surface.surface, styles.tone, styles.toast)} render={<motion.div {...animation} layout="position" />}>
    <BaseToast.Content className={styles.toastContent}>
      <Icon size={18} className={styles.toastIcon} aria-hidden="true" />
      <div className={styles.toastMessage}>
        <BaseToast.Title className={styles.toastTitle} />
        {toast.description && <BaseToast.Description className={styles.toastDescription} />}
        {toast.actionProps && <BaseToast.Action render={<Button size="compact" variant="ghost" className={styles.toastAction} />} />}
      </div>
      <BaseToast.Close aria-hidden={false} render={<IconButton aria-label={closeLabel} className={styles.toastClose}><XIcon /></IconButton>} />
    </BaseToast.Content>
  </BaseToast.Root>
}
