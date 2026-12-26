import { Toast as Base, type ToastObject } from '@base-ui/react/toast'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, IconButton } from '../actions/Actions'
import { FeedbackIcon, type FeedbackTone } from './FeedbackIcon'
import styles from './Feedback.module.scss'

export type ToastMessage = {
  message: string
  title?: string
  description?: string
  tone?: FeedbackTone
  duration?: number
  dismissible?: boolean
  urgent?: boolean
  action?: { label: string; onClick: (id: string) => void }
}

type ToastActions = {
  show: (message: ToastMessage & { id?: string }) => string | null
  update: (id: string, message: ToastMessage) => void
  dismiss: (id?: string) => void
}
const limit = 3
const durations = { success: 3000, info: 3000, warning: 5000, error: 6000, loading: 0 }
const Context = createContext<ToastActions | null>(null)

export function useToast() {
  const actions = useContext(Context)
  if (!actions) throw new Error('useToast requires ToastProvider')
  return actions
}

function notification(message: ToastMessage) {
  const { tone = 'info', title, description, action, urgent } = message
  const duration = tone === 'loading' ? 0 : (message.duration ?? (action ? 6000 : durations[tone]))
  return {
    type: tone,
    title: title ?? message.message,
    description: title ? message.message : description,
    priority: urgent && tone === 'error' ? ('high' as const) : ('low' as const),
    data: {
      ...message,
      tone,
      duration,
      dismissible: duration === 0 || (message.dismissible ?? (tone === 'error' || !!description || !!action)),
    },
  }
}

type ToastData = ReturnType<typeof notification>['data']

export type ToastProviderProps = {
  children: ReactNode
  label?: string
  closeLabel?: string
  className?: string
}

export function ToastProvider(props: ToastProviderProps) {
  // Base UI pauses the whole stack. Each visible message needs its own remaining time.
  return (
    <Base.Provider timeout={0} limit={limit}>
      <Outlet {...props} />
    </Base.Provider>
  )
}

function Outlet({
  children,
  label = 'Notifications',
  closeLabel = 'Dismiss notification',
  className,
}: ToastProviderProps) {
  const { add, update, close, toasts } = Base.useToastManager<ToastData>()
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [blocked, setBlocked] = useState(false)
  const [hidden, setHidden] = useState(document.hidden)
  const viewport = useRef<HTMLDivElement>(null)
  const origin = useRef<HTMLElement>(null)
  const [atRegion, setAtRegion] = useState(false)
  const [slots] = useState(() => new Map<string, boolean>())
  const actions = useMemo<ToastActions>(() => {
    function focusedControl() {
      const active = document.activeElement
      if (active instanceof HTMLElement && viewport.current?.contains(active)) return active
    }
    // Base UI normally pauses all timers together. Expiration of a sibling
    // must not move keyboard focus off an action that is still available.
    function dismiss(id?: string) {
      const active = focusedControl()
      const current = active?.closest<HTMLElement>('[data-toast]')
      close(id)
      if (id && current && current.dataset.toast !== id && document.activeElement !== active) {
        active?.focus({ preventScroll: true })
      }
    }
    // Reserve slots synchronously, including multiple calls in one render batch.
    // Never evict persistent work to make room for a transient result.
    return {
      show({ id, ...message }) {
        if ((!id || !slots.has(id)) && slots.size >= limit) {
          const current = focusedControl()?.closest<HTMLElement>('[data-toast]')?.dataset.toast
          const oldest = Array.from(slots).find(([key, persistent]) => !persistent && key !== current)
          if (!oldest) return null
          dismiss(oldest[0])
        }
        const next = notification(message)
        const key: string = add({ ...next, id, onClose: () => slots.delete(key) })
        slots.set(key, next.data.duration === 0)
        return key
      },
      update(id, message) {
        if (!slots.has(id)) return
        const next = notification(message)
        slots.set(id, next.data.duration === 0)
        update(id, next)
      },
      dismiss,
    }
  }, [add, close, update, slots])

  useLayoutEffect(() => {
    if (!host) return
    // Base UI marks outside portals when a modal owns interaction. Live regions
    // may still be exposed to assistive tech, so suspend the outlet explicitly.
    const sync = () => setBlocked(!!host.closest('[data-base-ui-inert]'))
    const visibility = () => setHidden(document.hidden)
    const observer = new MutationObserver(sync)
    for (let el: HTMLElement | null = host; el; el = el.parentElement) {
      observer.observe(el, { attributes: true, attributeFilter: ['data-base-ui-inert'] })
    }
    document.addEventListener('visibilitychange', visibility)
    sync()
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [host])

  return (
    <Context.Provider value={actions}>
      {children}
      <Base.Portal ref={setHost} data-workspace-design="" hidden={blocked} inert={blocked}>
        <Base.Viewport
          className={[styles.viewport, className].filter(Boolean).join(' ')}
          ref={viewport}
          aria-label={label}
          onFocus={event => {
            if (event.target !== event.currentTarget) return
            setAtRegion(true)
            if (
              event.relatedTarget instanceof HTMLElement &&
              !event.currentTarget.contains(event.relatedTarget)
            ) {
              origin.current = event.relatedTarget
            }
          }}
          onBlur={() => setAtRegion(false)}
          onKeyDown={event => {
            if (event.key !== 'Escape') return
            // Base.Root dismisses its own notification. Leave the enclosing modal intact.
            event.stopPropagation()
            if (event.target === event.currentTarget) origin.current?.focus({ preventScroll: true })
          }}
        >
          {toasts.map(t => (
            <Message
              key={t.id}
              toast={t}
              paused={blocked || hidden || atRegion}
              closeLabel={closeLabel}
              crowded={toasts.length > limit}
            />
          ))}
        </Base.Viewport>
      </Base.Portal>
    </Context.Provider>
  )
}

function Message({
  toast,
  paused,
  closeLabel,
  crowded,
}: {
  toast: ToastObject<ToastData>
  paused: boolean
  closeLabel: string
  crowded: boolean
}) {
  const { dismiss } = useToast()
  const { id, data, transitionStatus } = toast
  const { tone, action, duration, dismissible, title, description } = data!
  const ending = transitionStatus === 'ending'
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const remaining = useRef(duration)
  const stopped = paused || ending || hover || focus
  useLayoutEffect(() => {
    remaining.current = duration
  }, [duration, toast.updateKey])
  useLayoutEffect(() => {
    if (stopped || !duration) return
    const start = performance.now()
    const timer = window.setTimeout(() => dismiss(id), remaining.current)
    return () => {
      window.clearTimeout(timer)
      remaining.current = Math.max(0, remaining.current - (performance.now() - start))
    }
  }, [dismiss, id, stopped, duration, toast.updateKey])

  return (
    <Base.Root
      toast={toast}
      swipeDirection={[]}
      data-toast={id}
      data-tone={tone}
      data-surface="elevated"
      className={styles.toast}
      inert={ending}
      hidden={crowded && ending}
      onPointerEnter={e => {
        if (e.pointerType !== 'touch') setHover(true)
      }}
      onPointerLeave={() => setHover(false)}
      onPointerDown={e => {
        if (e.pointerType === 'touch') setHover(true)
      }}
      onPointerUp={e => {
        if (e.pointerType === 'touch') setHover(false)
      }}
      onPointerCancel={() => setHover(false)}
      onMouseDown={event => {
        // Pointer actions may disappear on update. Keep the original editing focus.
        if (event.button === 0 && (event.target as Element).closest('button')) event.preventDefault()
      }}
      onFocus={() => setFocus(true)}
      onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false)
      }}
    >
      <FeedbackIcon tone={tone} />
      <div className={styles.message}>
        <Base.Title className={title ? styles.title : undefined} />
        {toast.description && <Base.Description className={title ? undefined : styles.detail} />}
        {title && description && <div className={styles.detail}>{description}</div>}
      </div>
      {action && (
        <Base.Action
          render={<Button size="sm" variant="ghost" className={styles.action} />}
          onClick={e => {
            if (ending || e.detail > 1) return
            if (e.currentTarget.matches(':focus-visible')) toast.ref?.current?.focus()
            action.onClick(id)
          }}
        >
          {action.label}
        </Base.Action>
      )}
      {dismissible && (
        <Base.Close
          aria-hidden={false}
          render={
            <IconButton size="xs" aria-label={closeLabel}>
              <XIcon />
            </IconButton>
          }
        />
      )}
    </Base.Root>
  )
}
