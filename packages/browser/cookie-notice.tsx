import { useEffect, useState } from 'react'
import styles from './cookie-notice.module.scss'

const storageKey = 'gofurry.cookieNotice'
const copy = {
  en: {
    title: 'Cookie notice', privacy: 'Privacy Policy', dismiss: 'Got it',
    message: 'We use essential cookies to keep GoFurry working and remember your preferences.',
  },
  zh: {
    title: 'Cookie 使用说明', privacy: '隐私政策', dismiss: '知道了',
    message: '我们使用必要的 Cookie 保障 GoFurry 正常运行，并记住你的偏好设置。',
  },
}

export function CookieNotice({ locale, product, privacyHref }: { locale: 'zh' | 'en'; product: 'main' | 'start' | 'workspace'; privacyHref?: string }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    function read() {
      try { setVisible(localStorage.getItem(storageKey) !== 'seen') }
      catch { setVisible(true) }
    }
    read()
    window.addEventListener('storage', read)
    return () => window.removeEventListener('storage', read)
  }, [])
  if (!visible) return null
  const text = copy[locale]
  return <section aria-label={text.title} className={styles.notice} data-surface={product}>
    <strong>{text.title}</strong>
    <p>{text.message}</p>
    <div>
      <a href={privacyHref ?? (locale === 'zh' ? '/zh/privacy' : '/privacy')}>{text.privacy}</a>
      <button type="button" onClick={() => {
        try { localStorage.setItem(storageKey, 'seen') } catch { /* Dismiss for this visit. */ }
        setVisible(false)
      }}>{text.dismiss}</button>
    </div>
  </section>
}
