import { withRequestSignal } from '../request-signal'
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { ShuffleIcon } from '@phosphor-icons/react/dist/ssr/Shuffle'
import { entityPath } from '../catalog/public-path'
import { defaultLocale, localizedPath, type Locale } from '../locale-path'
import { channelDestinations } from './destinations'
import { Button } from './ui/actions'
import { PageNav } from './ui/navigation'
import { PageContainer } from './ui/page-container'
import { useToast } from './ui/toast'
import styles from './channel-navigation.module.scss'

export function ChannelNavigation({ pathname, locale, centered }: { pathname: string; locale: Locale; centered?: boolean }) {
  const path = localizedPath(pathname, defaultLocale()).replace(/\/+$/, '')
  const [, channel, section] = path.split('/')
  if (channel !== 'sites' && channel !== 'games') return null

  const currentSection = !section ? path
    : section === 'yearbook' ? `/${channel}/yearbook`
    : channel === 'games' && section === 'rankings' ? '/games/rankings'
    : channel === 'games' && section === 'calendar' ? '/games/calendar'
    : channel === 'games' && section === 'collections' ? '/games/collections'
    : `/${channel}/directory`
  const { label, items } = channelDestinations[channel]

  return <div className={styles.surface} data-centered={centered || undefined} lang={locale === 'zh' ? 'zh-Hans' : 'en'}>
    <PageContainer className={styles.container}>
      <PageNav label={label[locale]} variant="channel" items={items.map(item => ({
        href: localizedPath(item.path, locale),
        label: item.label[locale],
        current: item.path === path ? true : item.path === currentSection ? 'location' : undefined,
      }))} />
      {channel === 'games' && <div className={styles.actions}>
        <RandomGame locale={locale} exclude={section?.length === 16 ? section : undefined} />
      </div>}
    </PageContainer>
  </div>
}

function RandomGame({ locale, exclude }: { locale: Locale; exclude?: string }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const notify = useToast()
  const pending = useRef<AbortController | null>(null)
  useEffect(() => {
    setBusy(false)
    return () => { pending.current?.abort(); pending.current = null }
  }, [locale, exclude])
  async function pick() {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    try {
      const query = new URLSearchParams({ locale })
      if (exclude) query.set('exclude', exclude)
      const game = await withRequestSignal([controller.signal], 3500, async signal => {
        const response = await fetch('/api/v1/games/random?' + query, { signal })
        if (!response.ok) throw new Error()
        return response.json() as Promise<{ public_id: string; slug: string }>
      })
      if (controller.signal.aborted) return
      await navigate({ href: entityPath('games', game.public_id, game.slug, locale) })
    } catch {
      if (controller.signal.aborted) return
      notify({ title: locale === 'zh' ? '暂时无法随机发现游戏' : 'Could not find a random game', tone: 'danger' })
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(false) }
    }
  }
  const label = locale === 'zh' ? '随机游戏' : 'Random Game'
  return <Button variant="ghost" size="compact" icon={<ShuffleIcon />} loading={busy} hideLabelOnSmallScreens
    className={styles.random} aria-label={label} onClick={() => void pick()}>
    {label}
  </Button>
}
