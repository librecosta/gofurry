import { defaultLocale, localizedPath, type Locale, type Region } from '../locale-path'
import { channelDestinations } from './destinations'
import { PageNav } from './ui/navigation'
import { PageContainer } from './ui/page-container'
import styles from './channel-navigation.module.scss'

export function ChannelNavigation({ pathname, locale, region }: { pathname: string; locale: Locale; region: Region }) {
  const path = localizedPath(pathname, defaultLocale(region), region).replace(/\/+$/, '')
  const [, channel, section] = path.split('/')
  if (channel !== 'sites' && channel !== 'games') return null

  const currentSection = !section ? path
    : channel === 'games' && section === 'collections' ? '/games/collections'
    : `/${channel}/directory`
  const { label, items } = channelDestinations[channel]

  return <div className={styles.surface} lang={locale === 'zh' ? 'zh-Hans' : 'en'}>
    <PageContainer>
      <PageNav label={label[locale]} variant="channel" items={items.map(item => ({
        href: localizedPath(item.path, locale, region),
        label: item.label[locale],
        current: item.path === path ? true : item.path === currentSection ? 'location' : undefined,
      }))} />
    </PageContainer>
  </div>
}
