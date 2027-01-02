import { defaultLocale, localizedPath, type Locale } from '../locale-path'
import { channelDestinations } from './destinations'
import { PageNav } from './ui/navigation'
import { PageContainer } from './ui/page-container'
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

  return <div className={styles.surface} data-channel={channel} data-centered={centered || undefined} lang={locale === 'zh' ? 'zh-Hans' : 'en'}>
    <PageContainer centered={centered} className={styles.container}>
      <PageNav label={label[locale]} variant="channel" items={items.map(item => ({
        href: localizedPath(item.path, locale),
        label: item.label[locale],
        current: item.path === path ? true : item.path === currentSection ? 'location' : undefined,
      }))} />
    </PageContainer>
  </div>
}
