import { Dialog } from '@base-ui/react/dialog'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { restoreFocus } from '../desktop-input'
import { useStartPreferences } from '../preferences'
import { useWidgetMessages } from '../widget-messages'
import { useStartMessages } from '../messages'
import { StartButton } from './controls'
import { StartSpinner } from './feedback'
import styles from './overlays.module.scss'

// Keep resolved panels mounted so they can own their exit and focus lifetimes.
// Resolving a pending import never changes the caller's open state.
export function DeferredPanel<T>({ open, load, close, children, inline }: {
  open: boolean
  load: () => Promise<T>
  close: () => void
  children: (module: T) => ReactNode
  inline?: boolean
}) {
  const [module, setModule] = useState<T>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!open || module) return
    let active = true
    setFailed(false)
    void load().then(result => {
      if (active) setModule(() => result)
    }, () => { if (active) setFailed(true) })
    return () => { active = false }
  }, [open, module, load, attempt])
  if (module) return children(module)
  if (!open) return null
  return <PanelStatus inline={inline} close={close} failed={failed} retry={() => setAttempt(value => value + 1)} />
}

function PanelStatus({ close, failed, retry, inline }: {
  close: () => void; failed: boolean; retry: () => void; inline?: boolean
}) {
  const { locale } = useStartPreferences()
  const m = useStartMessages()
  const { reload } = useWidgetMessages()
  // A local cache hit should go straight to the real portal.
  const dismissed = useRef(false)
  function dismiss() {
    dismissed.current = true
    close()
  }
  const [waiting, setWaiting] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setWaiting(false), 120)
    return () => clearTimeout(timer)
  }, [])
  useEffect(() => {
    if (!waiting || inline || failed) return
    function cancel(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing) close()
    }
    document.addEventListener('keydown', cancel)
    return () => document.removeEventListener('keydown', cancel)
  }, [waiting, inline, failed, close])
  const label = failed ? (locale === 'zh' ? '加载失败' : 'Could not load') : (locale === 'zh' ? '加载中' : 'Loading')
  if (waiting && !failed && !inline) return createPortal(
    <div role="dialog" aria-busy="true" aria-label={label} data-start-pending
      className={styles.backdrop} style={{ background: 'transparent' }} onClick={close} />, document.body,
  )
  const content = <>
    {failed ? <><span role="alert">{label}</span><StartButton onClick={retry}>{m.retry}</StartButton>
      <StartButton onClick={() => window.location.reload()}>{reload}</StartButton></>
      : <span role="status" aria-label={label}><StartSpinner /></span>}
    <StartButton onClick={dismiss}>{m.close}</StartButton>
  </>
  if (inline) return <div className={styles.pending}>{content}</div>
  return <Dialog.Root open onOpenChange={value => { if (!value) dismiss() }}>
    <Dialog.Portal>
      <Dialog.Backdrop className={styles.backdrop} />
      <Dialog.Popup data-start-pending aria-label={label} finalFocus={() => dismissed.current && restoreFocus()} className={styles.popup + ' ' + styles.pending}>
        {content}
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>
}
