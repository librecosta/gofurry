import { lazy, Suspense, useMemo, useState } from 'react'
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { useAdDelivery, type Delivery } from '../advertising/delivery'
import { Placement } from '../advertising/placement'
import { entityPath } from '../catalog/public-path'
import { Button, InternalLink, Link as MainLink } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { EmptyState, ErrorState } from '../main/ui/feedback'
import { MediaFrame } from '../main/ui/media-frame'
import { Tabs } from '../main/ui/navigation'
import { InteractionDwell } from '../navigation/site-interactions'
import { gamePath } from './data'
import { profileCopy } from './profile-copy'
import { newsArticleID, profileMediaURL, profileTab, profileTabs, storyURL, utcDate, validApp, type Country, type Profile, type ProfileTab, type PublicGameGallery, type Story } from './profile-data'
import type { InsightsSample } from './profile-insights'
import { readGameExtra, readGameGallery, type ProfilePage } from './profile-load'
import { NewsArticleView } from './profile-news-article'
import { GameMediaBrowser } from './profile-published-gallery'
import { GameInformation, ProfileIntroduction } from './profile-rich-details'
import { DistributionChannels, GameIdentity, ProfileSidebar } from './profile-sections'
import { selectPublishedGallery } from './published-media'
import styles from './profile.module.scss'

const Insights = lazy(() => import('./profile-insights'))
export type ReadyProfile = Extract<ProfilePage, { state: 'ready' }>
function News({ profile, page }: { profile: Profile; page: ProfilePage }) {
  const m = profileCopy[page.locale]
  const [news, setNews] = useState(profile.news)
  const [status, setStatus] = useState<'idle' | 'loading' | 'failed'>('idle')
  const [unavailable, setUnavailable] = useState(profile.news_status === 'unavailable')
  async function load() {
    if (status === 'loading') return
    setStatus('loading')
    try {
      const reply = await readGameExtra({ data: { id: page.id, locale: page.locale, region: page.region, view: 'news', after: news.after } })
      if (reply.state !== 'ready' || !('items' in reply.data)) throw new Error('News unavailable')
      const updated = reply.data
      setNews(previous => ({ after: updated.after, items: [...previous.items, ...updated.items.filter(item =>
        !previous.items.some(p => p.app_id === item.app_id && p.gid === item.gid))] }))
      setUnavailable(false)
      setStatus('idle')
    } catch { setStatus('failed') }
  }
  const rows = news.items.flatMap((item: Story) => {
    const href = storyURL(item)
    const cover = profileMediaURL(item.cover)
    return href ? [<li key={item.app_id + '/' + item.gid}>
      {cover && <MediaFrame ratio="landscape" src={cover} alt="" />}
      <div>
        {newsArticleID(item.article_id) ? <InternalLink className={styles.newsTitle} variant="footer"
          to={entityPath('games', profile.public_id, profile.slug, page.locale, page.region)}
          search={{ article: item.article_id }} hash="news" lang={item.locale}>{item.title}</InternalLink>
          : <MainLink className={styles.newsTitle} variant="footer" externalIcon href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{item.title}</MainLink>}
        <p className={styles.newsMeta}><span>Steam</span><time dateTime={item.published_at}>{utcDate(item.published_at, page.locale)}</time>
          {newsArticleID(item.article_id) && <MainLink variant="footer" externalIcon href={href} target="_blank" rel="noopener noreferrer"
            referrerPolicy="no-referrer">{page.locale === 'zh' ? '原文' : 'Original'}</MainLink>}
        </p>
        {item.summary && <p className={styles.newsSummary} lang={item.locale}>{item.summary}</p>}
      </div>
    </li>] : []
  })
  return <section id="news" className={styles.section}>
    <SectionHeader title={m.news} variant="compact" />
    {page.state === 'ready' && (page.article ? <NewsArticleView article={page.article} locale={page.locale} />
      : page.article === null ? <p role="status">{m.articleUnavailable}</p> : null)}
    {rows.length > 0 ? <ol className={styles.news}>{rows}</ol>
      : <p className={styles.muted}>{unavailable ? m.newsError : m.noNews}</p>}
    {status === 'failed' && <p role="status">{m.newsError}</p>}
    {(news.after || unavailable) && <Button type="button" variant="secondary" size="compact"
      disabled={status === 'loading'} onClick={() => void load()}>{status === 'loading' ? m.loading : status === 'failed' ? m.retry : m.more}</Button>}
  </section>
}

export function GameProfileView({ page }: { page: ProfilePage }) {
  const m = profileCopy[page.locale]
  const router = useRouter()
  if (page.state !== 'ready') return <ErrorState heading="h1" title={m.unavailable}
    action={<Button variant="secondary" onClick={() => void router.invalidate()}>{m.retry}</Button>} />
  return <PublishedProfile page={page} />
}

function PublishedProfile({ page }: { page: ReadyProfile }) {
  const { locale, region, id } = page
  const ads = useAdDelivery(locale, 'games.profile')
  const navigate = useNavigate()
  const location = useLocation()
  const params = new URLSearchParams(location.searchStr)
  const tab = newsArticleID(params.get('article')) || location.hash === 'news' ? 'news' : profileTab(params.get('tab'))
  return <GameProfileComposition page={page} ads={ads} tab={tab}
    mediaPath={{ to: '.', search: { tab: 'media' } }}
    loadMedia={after => readGameGallery({ data: { id, locale, region, after } })}
    onTabChange={next => {
      if (tab !== next) void navigate({ to: '.', search: next === 'overview' ? {} : { tab: next }, hash: '', resetScroll: false })
    }} />
}

export function GameProfileComposition({ page, tab, onTabChange, ads = [], loadMedia, mediaPath, insightSample }: {
  page: ReadyProfile; tab: ProfileTab; onTabChange: (tab: ProfileTab) => void; ads?: Delivery[]
  loadMedia: (after: string) => Promise<PublicGameGallery | null>
  mediaPath?: { to: string; search: { tab: 'media' } }; insightSample?: InsightsSample
}) {
  const { profile, id, locale, region } = page
  const zh = locale === 'zh'
  const m = profileCopy[locale]
  const ordered = useMemo(() => selectPublishedGallery(profile.gallery_presentation), [profile.gallery_presentation])
  const steam = profile.sources.filter(source => source.platform_code === 'steam' && source.active && !source.demo && validApp(source.external_key))
  const labels = { overview: m.about, media: m.media, information: m.details, insights: m.insights, news: m.news }
  const context = { profile, locale, region }
  const [market, setMarket] = useState<Country>(region === 'CN' ? 'cn' : 'us')
  const viewMedia = zh ? '查看全部媒体' : 'View all media'
  const mediaLink = mediaPath ? <InternalLink variant="section" {...mediaPath} resetScroll={false}>{viewMedia}</InternalLink>
    : <Button size="compact" variant="ghost" onClick={() => onTabChange('media')}>{viewMedia}</Button>

  return <article className={styles.profile}>
    {profile.interactions && <InteractionDwell publicID={id} subject="games" />}
    <InternalLink className={styles.back} variant="footer" to={gamePath('directory', locale, region)}
      leadingIcon={<ArrowLeftIcon size={15} />}>{m.browse}</InternalLink>
    <GameIdentity {...context} origin={page.origin} />
    {!profile.localizations.some(item => item.locale === locale) && <p className={styles.muted}>{m.untranslated}</p>}
    <div className={styles.layout}>
      <div className={styles.railTop}>
        <Placement items={ads} placement="games.profile" format="compact" tablet locale={locale} region={region} />
        <DistributionChannels {...context} market={market} onMarketChange={setMarket} />
      </div>
      <div className={styles.content}>
        <Tabs.Root value={tab} onValueChange={onTabChange}>
          <div className={styles.tabBar}><Tabs.List aria-label={zh ? '游戏详情' : 'Game profile'}>
            {profileTabs.map(value => <Tabs.Tab key={value} value={value}>{labels[value]}</Tabs.Tab>)}
          </Tabs.List></div>
          <Tabs.Panel value={tab} className={styles.panel}>
            {(tab === 'overview' || tab === 'media') && <>
              {ordered && (ordered.items.length > 0 || tab === 'media' && ordered.next) && <GameMediaBrowser ordered={ordered} locale={locale} complete={tab === 'media'} viewAll={mediaLink} loadPage={loadMedia} />}
              {tab === 'overview' ? <ProfileIntroduction value={profile.published_details} locale={locale} />
                : !ordered?.items.length && !ordered?.next && <EmptyState title={zh ? '暂无已发布媒体' : 'No published media'} heading="p" />}
            </>}
            {tab === 'information' && <GameInformation profile={profile} locale={locale} />}
            {tab === 'insights' && (steam.length
              ? <Suspense fallback={<p role="status">{m.loading}</p>}>
                <Insights page={page} sources={steam} market={market} onMarketChange={setMarket} sample={insightSample} />
              </Suspense>
              : <p className={styles.muted}>{m.noSteam}</p>)}
            {tab === 'news' && <News profile={profile} page={page} />}
          </Tabs.Panel>
        </Tabs.Root>
      </div>
      <ProfileSidebar {...context} />
    </div>
  </article>
}
