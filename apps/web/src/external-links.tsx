import { createContext, useContext, useEffect, useRef, useState, type ComponentPropsWithRef, type ComponentType, type MouseEvent, type ReactNode, type RefObject } from 'react'
import type { Locale } from './locale-path'
import { externalURL, isProductURL } from './external-url'

const storageKey = 'gofurry.externalLinkWarnings'

const messages = {
  zh: {
    label: '外链访问提示', title: '即将离开 GoFurry', visit: '继续访问', cancel: '取消', close: '关闭',
    notice: '你即将访问第三方网站，其内容、服务及隐私政策由该网站独立负责，请自行判断后继续访问。',
    disable: '关闭外链访问提示', confirm: '确认关闭',
    change: '关闭后，你点击第三方链接时将直接前往目标网站，GoFurry 不再显示跳转确认。',
    risk: '第三方网站的内容、服务、安全性及隐私政策不受 GoFurry 控制。请自行判断访问风险。你可以随时在偏好设置中重新开启提示。',
    accept: '我已阅读并理解上述声明，同意关闭外链访问提示。',
    error: '无法保存偏好，请允许本站使用本地存储。',
  },
  en: {
    label: 'External link warnings', title: 'Leaving GoFurry', visit: 'Continue', cancel: 'Cancel', close: 'Close',
    notice: 'You are about to visit a third-party website. Its content, services and privacy practices are managed independently of GoFurry.',
    disable: 'Disable external link warnings', confirm: 'Confirm and disable',
    change: 'Once disabled, third-party links will open directly without a confirmation dialog.',
    risk: 'Third-party websites operate independently of GoFurry. Please assess their content, security and privacy practices before visiting. You can re-enable warnings in preferences at any time.',
    accept: 'I have read and understood this notice and agree to disable external link warnings.',
    error: 'Could not save your preference. Allow local storage for this site.',
  },
}

export const externalNotice = (locale: Locale) => messages[locale].notice

type Anchor = ComponentPropsWithRef<'a'>
type Visit = Pick<Anchor, 'rel' | 'target' | 'referrerPolicy' | 'onClick' | 'onAuxClick'> & {
  href: string
}
type Warning = { url: URL; visit: Visit; source: HTMLAnchorElement }
type Controls = {
  warnings: boolean
  privateReferrer: boolean
  prompt: (warning: Warning) => void
  change: (enabled: boolean, trigger?: HTMLElement | null) => void
}
const Context = createContext<Controls | null>(null)
export function useLinkPreference(locale: Locale) {
  const controls = useContext(Context)
  return controls && { label: messages[locale].label, checked: controls.warnings, change: controls.change }
}

export type LinkDialogProps = {
  text: typeof messages.en
  open: boolean
  warning?: Warning
  checked: boolean
  setChecked: (value: boolean) => void
  error: boolean
  cancel: RefObject<HTMLButtonElement | null>
  trigger: RefObject<HTMLElement | null>
  close: () => void
  disable: () => void
  confirm: () => void
}

export function ExternalLinks({ locale, children, dialog: Dialog, preview, privateReferrer = false }: {
  locale: Locale; children: ReactNode; dialog: ComponentType<LinkDialogProps>; preview?: boolean; privateReferrer?: boolean
}) {
  const [warnings, setWarnings] = useState(true)
  const [pending, setPending] = useState<Warning | 'disable' | null>(null)
  const [checked, setChecked] = useState(false)
  const [error, setError] = useState(false)
  const trigger = useRef<HTMLElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (preview) return
    function sync() {
      try { setWarnings(localStorage.getItem(storageKey) !== 'disabled') }
      catch { setWarnings(true) }
    }
    sync()
    window.addEventListener('storage', sync)
    window.addEventListener('pageshow', sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('pageshow', sync)
    }
  }, [preview])

  function close() {
    setPending(null)
    setChecked(false)
    setError(false)
  }
  function save(enabled: boolean) {
    if (!preview) {
      try {
        if (enabled) localStorage.removeItem(storageKey)
        else localStorage.setItem(storageKey, 'disabled')
      } catch {
        if (!enabled) { setError(true); return }
      }
    }
    setWarnings(enabled)
    close()
  }
  function disable() {
    setPending('disable')
    cancel.current?.focus()
  }
  const controls: Controls = {
    warnings, privateReferrer,
    prompt(warning) {
      trigger.current = warning.source
      const { visit } = warning
      setPending({ ...warning, visit: {
        ...visit,
        onClick: event => { visit.onClick?.(event); close() },
        onAuxClick: event => { if (event.button === 1) { visit.onAuxClick?.(event); close() } },
      } })
    },
    change(enabled, element) {
      if (enabled) return save(true)
      trigger.current = element ?? null
      disable()
    },
  }
  const warning = pending && pending !== 'disable' ? pending : undefined
  return <>
    <Context value={controls}>{children}</Context>
    <Dialog text={messages[locale]} open={!!pending} warning={warning} close={close} disable={disable}
      confirm={() => { if (checked) save(false) }} checked={checked} setChecked={setChecked} error={error} trigger={trigger} cancel={cancel} />
  </>
}

function confirmNavigation(controls: Controls | null, event: MouseEvent, link: HTMLAnchorElement, url: URL, actions?: Pick<Visit, 'onClick' | 'onAuxClick'>) {
  if (!controls?.warnings || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
    url.origin === location.origin || isProductURL(url)) return false

  event.preventDefault()
  // Keep the destination and its business action together even if a carousel advances.
  controls.prompt({ url, source: link, visit: {
    href: url.href, target: link.target || undefined, rel: link.rel || undefined,
    referrerPolicy: (link.referrerPolicy || undefined) as Anchor['referrerPolicy'],
    ...actions,
  } })
  return true
}

export function ExternalLink({ href, onClick, onAuxClick, rel, target, referrerPolicy, ...props }: Anchor) {
  const controls = useContext(Context)
  const url = href && externalURL(href)
  if (!url) return null
  if (target === '_blank' && !rel?.split(/\s+/).includes('noopener')) rel = rel ? 'noopener ' + rel : 'noopener'
  return <a {...props} href={href} target={target} rel={rel}
    referrerPolicy={controls?.privateReferrer ? 'no-referrer' : referrerPolicy} onAuxClick={onAuxClick}
    onClick={event => {
      if (!event.defaultPrevented && !confirmNavigation(controls, event, event.currentTarget, url, { onClick, onAuxClick })) onClick?.(event)
    }} />
}

// The API sanitizes rich HTML and sets link relations before SSR.
export function useRichLinkClick() {
  const controls = useContext(Context)
  return (event: MouseEvent<HTMLElement>) => {
    const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]')
    if (event.defaultPrevented || !link || !event.currentTarget.contains(link)) return
    const href = link.getAttribute('href')
    if (!href || href.startsWith('#') || link.protocol === 'mailto:') return
    const url = externalURL(href)
    if (!url) event.preventDefault()
    else confirmNavigation(controls, event, link, url)
  }
}
