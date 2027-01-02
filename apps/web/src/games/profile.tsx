import { RestrictedActions } from '../main/content-context'
import { RestrictedContent } from '../main/content-access'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { useAdDelivery, type Delivery } from '../advertising/delivery'
import { entityPath } from '../catalog/public-path'
import { Button, InternalLink, Link as MainLink } from '../main/ui/actions'
import { SectionHeader } from '../main/ui/editorial'
import { EmptyState, ErrorState } from '../main/ui/feedback'
import { MediaFrame } from '../main/ui/media-frame'
import { useDetailReviews, useReviewTab } from '../main/community/detail-reviews'
import { Tabs } from '../main/ui/navigation'
import { InteractionDwell } from '../navigation/site-interactions'
import { displayCopy, gamePath } from './data'
import { profileCopy } from './profile-copy'
import { useStoreRegion } from '../preferences'
import { usePageMarket, type PageMarket } from './page-market'
import { priceMarkets, type Country } from './markets'
import { marketOffer, newsArticleID, profileMediaURL, profileTab, profileTabs, storyURL, utcDate, validApp, type NewsArticle, type Profile, type ProfileTab, type PublicGameGallery, type Story } from './profile-data'
import Insights, { type InsightsCache, type InsightsSample } from './profile-insights'
import { readGameArticle, readGameExtra, readGameGallery, type ProfilePage } from './profile-load'
import { NewsArticleView } from './profile-news-article'
import { GameMediaBrowser } from './profile-published-gallery'
import { GameInformation, ProfileIntroduction } from './profile-rich-details'
import { DistributionChannels, GameIdentity, ProfileSidebar } from './profile-sections'
import { selectPublishedGallery } from './published-media'
import { revealItem } from './profile-scroll'
import styles from './profile.module.scss'

export type ReadyProfile = Extract<ProfilePage, { state: 'ready' }>
function News({ profile, page, articleID }: { profile: Profile; page: ReadyProfile; articleID?: string }) {
  const { id, locale } = page
  const m = profileCopy[locale]
  const [news, setNews] = useState(profile.news)
  const [loadedArticle, setLoadedArticle] = useState<{ id: string; article: NewsArticle | null }>()
  const article = page.articleID === articleID ? page.article : loadedArticle?.id === articleID ? loadedArticle?.article : undefined
  const [status, setStatus] = useState<'idle' | 'loading' | 'failed'>('idle')
  const [unavailable, setUnavailable] = useState(profile.news_status === 'unavailable')
  useEffect(() => {
    if (!articleID || page.articleID === articleID) return
    const controller = new AbortController()
    const complete = (article: NewsArticle | null) => {
      if (!controller.signal.aborted) setLoadedArticle({ id: articleID, article })
    }
    readGameArticle({ data: { id, locale, article: articleID }, signal: controller.signal }).then(complete, () => complete(null))
    return () => controller.abort()
  }, [id, locale, articleID, page.articleID])
  async function load() {
    if (status === 'loading') return
    setStatus('loading')
    try {
      const reply = await readGameExtra({ data: { id: page.id, locale: page.locale, view: 'news', after: news.after } })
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
          to={entityPath('games', profile.public_id, profile.slug, page.locale)}
          search={prev => ({ market: 'market' in prev ? prev.market : undefined, article: item.article_id })} hash="news" lang={item.locale}>{item.title}</InternalLink>
          : <MainLink className={styles.newsTitle} variant="footer" externalIcon href={href} target="_blank">{item.title}</MainLink>}
        <p className={styles.newsMeta}><span>Steam</span><time dateTime={item.published_at}>{utcDate(item.published_at, page.locale)}</time>
          {newsArticleID(item.article_id) && <MainLink variant="footer" externalIcon href={href} target="_blank">{page.locale === 'zh' ? '原文' : 'Original'}</MainLink>}
        </p>
        {item.summary && <p className={styles.newsSummary} lang={item.locale}>{item.summary}</p>}
      </div>
    </li>] : []
  })
  return <section id="news" className={styles.section}>
    <SectionHeader title={m.news} variant="compact" />
    {article ? <NewsArticleView article={article} locale={locale} />
      : article === null ? <p role="status">{m.articleUnavailable}</p>
        : articleID ? <p role="status">{m.loading}</p> : null}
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
  const { locale, id } = page
  const reviewSearch = useReviewTab(id)
  const ads = useAdDelivery(locale, 'games.profile')
  const navigate = useNavigate()
  const location = useLocation()
  const params = new URLSearchParams(location.searchStr)
  const market = usePageMarket()
  const article = params.get('article')
  const articleID = newsArticleID(article) ? article : undefined
  const tab = articleID || location.hash === 'news' ? 'news' : profileTab(params.get('tab'))
  return <GameProfileComposition page={page} selection={market} ads={ads} tab={tab} articleID={articleID}
    mediaPath={{ to: '.', search: { tab: 'media', market: market.selected } }}
    loadMedia={after => readGameGallery({ data: { id, locale, after } })}
    onTabChange={next => {
      if (tab !== next) void navigate({ to: '.', search: {
        ...location.search, market: market.selected, tab: next === 'overview' ? undefined : next,
        article: undefined, ...reviewSearch(next),
      }, hash: '', resetScroll: false })
    }} />
}

export function GameProfileComposition({ page, tab, onTabChange, ads = [], loadMedia, mediaPath, insightSample, articleID, selection }: {
  page: ReadyProfile; tab: ProfileTab; onTabChange: (tab: ProfileTab) => void; ads?: Delivery[]; articleID?: string
  loadMedia: (after: string) => Promise<PublicGameGallery | null>
  selection?: PageMarket; mediaPath?: { to: string; search: { tab: 'media'; market?: Country } }; insightSample?: InsightsSample
}) {
  const { profile, id, locale } = page
  const zh = locale === 'zh'
  const m = profileCopy[locale]
  const restricted = !!profile.restricted
  const title = displayCopy(profile, locale)?.name ?? id
  const cover = profile.gallery_presentation?.cover ?? profile.cover
  const reviewTabs = useRef<HTMLDivElement>(null)
  const reviews = useDetailReviews(restricted ? undefined : {
    kind: 'game', id, slug: profile.slug, name: title,
    image: profileMediaURL(cover?.thumbnail_url) ?? profileMediaURL(cover?.full_url),
  }, tab === 'reviews', () => {
    onTabChange('reviews')
    reviewTabs.current?.scrollIntoView({ block: 'start' })
  })
  const ordered = useMemo(() => restricted ? undefined : selectPublishedGallery(profile.gallery_presentation), [restricted, profile.gallery_presentation])
  const steam = profile.sources.filter(source => source.platform_code === 'steam' && source.active && source.details?.type !== 'demo' && validApp(source.external_key))
  const labels = { overview: m.about, media: m.media, information: m.details, insights: m.insights, news: m.news, reviews: zh ? '评价' : 'Reviews' }
  const context = { profile, locale }
  const stores = priceMarkets(locale, useStoreRegion())
  const [sample, change] = useState<Country>()
  const choice = selection ?? { selected: sample, change }
  const market = choice.selected ?? stores.find(country => steam.some(source => marketOffer(source, country).quote)) ?? stores[0]
  const insightsCache = useRef<InsightsCache>(new Map())
  const viewMedia = zh ? '查看全部媒体' : 'View all media'
  const mediaLink = mediaPath ? <InternalLink variant="footer" {...mediaPath} resetScroll={false}>{viewMedia}</InternalLink>
    : <Button size="compact" variant="ghost" onClick={() => onTabChange('media')}>{viewMedia}</Button>

  const tabBar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const bar = tabBar.current!
    const reveal = () => revealItem(bar, bar.querySelector('[aria-selected="true"]'))
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [tab])

  const [stacked, setStacked] = useState(false)
  useLayoutEffect(() => {
    const query = window.matchMedia('(width < 960px)')
    const update = () => setStacked(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  const channels = profile.sources.length > 0 && <RestrictedActions value={restricted}>
    <DistributionChannels {...context} market={market} selection={choice} />
  </RestrictedActions>

  return <article className={styles.profile}>
    {profile.interactions && <InteractionDwell publicID={id} subject="games" />}
    <InternalLink className={styles.back} variant="footer" to={gamePath('directory', locale)}
      leadingIcon={<ArrowLeftIcon size={15} />}>{m.browse}</InternalLink>
    <GameIdentity {...context} origin={page.origin} summary={reviews.summary} correction={reviews.correction} />
    {!profile.localizations.some(item => item.locale === locale) && <p className={styles.muted}>{m.untranslated}</p>}
    <div className={styles.content} ref={reviewTabs} onPlayCapture={event => {
      if (tab !== 'overview' || !(event.target instanceof HTMLVideoElement)) return
      // Published introductions can also contain videos.
      event.currentTarget.querySelectorAll('video').forEach(video => {
        if (video !== event.target && !video.paused) video.pause()
      })
    }}>
      <Tabs.Root value={tab} onValueChange={onTabChange}>
        <div className={styles.tabBar} ref={tabBar}><Tabs.List aria-label={zh ? '游戏详情' : 'Game profile'}>
          {profileTabs.map(value => <Tabs.Tab key={value} value={value}>{labels[value]}</Tabs.Tab>)}
        </Tabs.List></div>
        <div className={styles.layout} data-overview={tab === 'overview' || undefined}>
          {stacked && tab !== 'overview' && channels}
          <Tabs.Panel value={tab} className={styles.panel}>
            {restricted && tab !== 'information' && <RestrictedContent locale={locale} />}
            {(tab === 'overview' || tab === 'media') && <>
              {ordered && (ordered.items.length > 0 || tab === 'media' && ordered.next) && <GameMediaBrowser ordered={ordered} locale={locale} complete={tab === 'media'} viewAll={mediaLink} loadPage={loadMedia} />}
              {stacked && tab === 'overview' && channels}
              {tab === 'overview' ? <ProfileIntroduction value={profile.published_details} locale={locale} />
                : !restricted && !ordered?.items.length && !ordered?.next && <EmptyState title={zh ? '暂无已发布媒体' : 'No published media'} heading="p" />}
            </>}
            {tab === 'information' && <GameInformation profile={profile} locale={locale} />}
            {!restricted && tab === 'insights' && (steam.length
              ? <Insights page={page} sources={steam} market={market} selection={choice}
                sample={insightSample} cache={insightsCache.current} />
              : <p className={styles.muted}>{m.noSteam}</p>)}
            {reviews.panel}
            {!restricted && tab === 'news' && <News profile={profile} page={page} articleID={articleID} />}
          </Tabs.Panel>
          <RestrictedActions value={restricted}>
            <ProfileSidebar {...context} ads={ads} stacked={stacked}>{!stacked && channels}</ProfileSidebar>
          </RestrictedActions>
        </div>
      </Tabs.Root>
    </div>
  </article>
}
