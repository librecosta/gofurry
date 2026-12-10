import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { ShuffleIcon } from '@phosphor-icons/react/dist/ssr/Shuffle'
import { entityPath } from '../catalog/public-path'
import { defaultLocale, localizedPath, type Locale, type Region } from '../locale-path'
import { channelDestinations } from './destinations'
import { Button } from './ui/actions'
import { PageNav } from './ui/navigation'
import { PageContainer } from './ui/page-container'
import { useToast } from './ui/toast'
import styles from './channel-navigation.module.scss'

export function ChannelNavigation({ pathname, locale, region }: { pathname: string; locale: Locale; region: Region }) {
  const path = localizedPath(pathname, defaultLocale(region), region).replace(/\/+$/, '')
  const [, channel, section] = path.split('/')
  if (channel !== 'sites' && channel !== 'games') return null

  const currentSection = !section ? path
    : section === 'yearbook' ? `/${channel}/yearbook`
    : channel === 'games' && section === 'calendar' ? '/games/calendar'
    : channel === 'games' && section === 'collections' ? '/games/collections'
    : `/${channel}/directory`
  const { label, items } = channelDestinations[channel]

  return <div className={styles.surface} lang={locale === 'zh' ? 'zh-Hans' : 'en'}>
    <PageContainer className={styles.container}>
      <PageNav label={label[locale]} variant="channel" items={items.map(item => ({
        href: localizedPath(item.path, locale, region),
        label: item.label[locale],
        current: item.path === path ? true : item.path === currentSection ? 'location' : undefined,
      }))} />
      {channel === 'games' && <div className={styles.actions}>
        <RandomGame locale={locale} region={region} exclude={section?.length === 16 ? section : undefined} />
      </div>}
    </PageContainer>
  </div>
}

function RandomGame({ locale, region, exclude }: { locale: Locale; region: Region; exclude?: string }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const notify = useToast()
  async function pick() {
    setBusy(true)
    try {
      const query = new URLSearchParams({ locale })
      if (exclude) query.set('exclude', exclude)
      const response = await fetch('/api/v1/games/random?' + query, { signal: AbortSignal.timeout(3500) })
      if (!response.ok) throw new Error()
      const game = await response.json() as { public_id: string; slug: string }
      await navigate({ href: entityPath('games', game.public_id, game.slug, locale, region) })
    } catch {
      notify({ title: locale === 'zh' ? '暂时无法随机发现游戏' : 'Could not find a random game', tone: 'danger' })
    } finally {
      setBusy(false)
    }
  }
  const label = locale === 'zh' ? '随机游戏' : 'Random Game'
  return <Button variant="ghost" size="compact" icon={<ShuffleIcon />} loading={busy} hideLabelOnSmallScreens
    className={styles.random} aria-label={label} onClick={() => void pick()}>
    {label}
  </Button>
}
