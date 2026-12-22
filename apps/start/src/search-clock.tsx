import { useEffect, useState } from 'react'
import { useStartPreferences } from './preferences'
import { useStartMessages } from './messages'
import { useStartSurface } from './ui/start-material'
import { cx } from './styles/classes'
import { clockText } from './clock-time'
import styles from './search.module.scss'

function ClockText() {
  const { locale, clockFormat } = useStartPreferences()
  const [date, setDate] = useState(() => new Date())
  useEffect(() => {
    let timer: number
    function sync() {
      window.clearTimeout(timer)
      if (document.hidden) return
      const now = new Date()
      setDate(now)
      timer = window.setTimeout(sync, 60000 - now.getTime() % 60000)
    }
    sync()
    window.addEventListener('pageshow', sync)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pageshow', sync)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  const { time, full, short } = clockText(date, locale, clockFormat)
  return <time dateTime={date.toISOString()}>
    <strong>{time}</strong>
    <span className={styles.fullDate}>{full}</span>
    <span className={styles.shortDate}>{short}</span>
  </time>
}

export function SearchClock({ wake }: { wake?: () => void }) {
  const { searchShape, clockFormat } = useStartPreferences()
  const m = useStartMessages()
  const glass = useStartSurface('clock')
  const Tag = wake ? 'button' : 'div'
  return <Tag data-search-clock={clockFormat} data-search-shape={searchShape}
    type={wake ? 'button' : undefined} aria-label={wake ? m.search : undefined} onClick={wake}
    data-start-transparent={glass.props['data-start-transparent']}
    className={cx(styles.search, styles.clock, glass.ready && styles.liquidSearch, glass.transparent && glass.className)}>
    {glass.enabled && <span aria-hidden="true" {...glass.props} className={cx(styles.searchSurface, glass.className)} />}
    {glass.binding}
    <ClockText />
  </Tag>
}
