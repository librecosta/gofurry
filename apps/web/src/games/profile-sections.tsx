import type { Delivery } from '../advertising/delivery'
import { useWidePlacement } from '../advertising/placement'
import { PromotionStrip } from '../navigation/site-promotion'
import { RestrictedContent } from '../main/content-access'
import type { MouseEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { SteamLogoIcon } from '@phosphor-icons/react/dist/ssr/SteamLogo'
import { Contributors } from '../main/community/reviews'
import { entityPath } from '../catalog/public-path'
import { SiteOfficialLinks } from '../catalog/site-information'
import type { Locale } from '../locale-path'
import { ButtonLink } from '../main/ui/actions'
import { Table, Tag } from '../main/ui/data-display'
import { SectionHeader } from '../main/ui/editorial'
import { MediaFrame } from '../main/ui/media-frame'
import { MarketField, type PageMarket } from './page-market'
import { SharePopover } from '../main/ui/share-popover'
import { gameOutbound } from '../navigation/site-interactions'
import { displayCopy, gamePath, stores } from './data'
import { RankingCover } from './ranking-cover'
import ranking from './steam-rankings.module.scss'
import { GameGenres, GamePlatforms, GamePrice } from './game-card'
import { text } from './messages'
import { profileCopy } from './profile-copy'
import { countries, type Country } from './markets'
import { marketOffer, money, profileMediaURL, sourceURL, utcDate, type Profile } from './profile-data'
import styles from './profile.module.scss'

type Context = { profile: Profile; locale: Locale }

export function releaseDate(profile: Profile, locale: Locale) {
  const { release } = profile
  if (release?.day) return <time dateTime={release.day}>{utcDate(release.day, locale)}</time>
  if (release && !['none', 'unknown', 'tba'].includes(release.precision)) return release.text || undefined
}

export function GameIdentity({ profile, locale, origin, summary, correction }: Context & { origin: string; summary?: React.ReactNode; correction?: React.ReactNode }) {
  const zh = locale === 'zh'
  const copy = profileCopy[locale]
  const display = displayCopy(profile, locale)
  const cover = profile.gallery_presentation?.cover ?? profile.cover
  const genres = profile.taxonomy?.filter(term => term.role !== 'tag')
  const date = profile.release_state === 'unknown' ? undefined : releaseDate(profile, locale)
  const state = profile.release_state === 'released' ? copy.released : profile.release_state === 'upcoming' ? copy.upcoming : undefined
  const statuses = [state, date, profile.release?.early_access && (zh ? '抢先体验' : 'Early Access'),
    profile.development_ended && (zh ? '已停止开发' : 'Development ended'),
    profile.service_ended && (zh ? '已停止服务' : 'Service ended')].filter(Boolean)
  const title = display?.name ?? profile.public_id
  const url = new URL(entityPath('games', profile.public_id, profile.slug, display?.locale ?? locale), origin).href
  return <header className={styles.identity} data-game-profile>
    {profile.restricted ? <RestrictedContent locale={locale} artwork /> : <MediaFrame className={styles.identityCover} ratio="game" alt="" src={profileMediaURL(cover?.full_url)}
      fallbackSrc={profileMediaURL(cover?.thumbnail_url)} emptyLabel={zh ? '暂无封面' : 'No cover available'} loading="eager" />}
    <div className={styles.identityName}>
      <h1 lang={display?.locale}>{display?.name ?? profile.public_id}</h1>
      <div className={styles.identityMeta}>
        <GameGenres game={{ ...profile, genres: genres?.map(term => term.code), editorial_tags: genres }} />
        <GamePlatforms systems={profile.runtime_platforms} locale={locale} />
      </div>
    </div>
    {(summary || display?.summary || statuses.length > 0) && <div className={styles.identityDetails}>
      {display?.summary && <p lang={display.locale}>{display.summary}</p>}
      {statuses.length > 0 && <ul>{statuses.map((item, i) => <li key={i}>{item}</li>)}</ul>}
      {summary}
    </div>}
    <div className={styles.share}>
      {correction}
      <SharePopover label={zh ? '分享游戏' : 'Share game'} title={title} url={url} locale={locale} />
    </div>
  </header>
}

export function DistributionChannels({ profile, locale, market, selection }: Context & {
  market: Country; selection: PageMarket
}) {
  const zh = locale === 'zh'
  const m = profileCopy[locale]
  const steam = profile.sources.find(source => source.platform_code === 'steam' && source.active && !source.delisted && source.details?.type !== 'demo')
  if (!profile.sources.length) return null
  const primary = profile.sources.find(source => source.preferred && source.details?.type !== 'demo' && sourceURL(source)) ??
    profile.sources.find(source => source.details?.type !== 'demo' && sourceURL(source))
  return <section className={styles.distribution} aria-label={m.stores}>
    <ul className={styles.stores}>{profile.sources.map(source => {
      const code = stores.find(item => item === source.platform_code)
      const label = source.channel_name || (code ? text[locale][code] : source.platform_code)
      const href = sourceURL(source)
      const { quote, minimum, free } = marketOffer(source, market)
      const main = source === primary
      const Icon = code === 'steam' ? SteamLogoIcon : code === 'website' ? GlobeIcon : GameControllerIcon
      const state = !source.active ? m.historical : source.delisted ? (zh ? '已停止销售' : 'Delisted') : source.details?.type === 'demo' ? (zh ? '试玩' : 'Demo') : undefined
      const record = (event: MouseEvent<HTMLAnchorElement>) => gameOutbound(profile.public_id, source.interaction_key, event)
      const visit = { target: '_blank', referrerPolicy: 'strict-origin' as const,
        'aria-label': m.visit + ' ' + label, onClick: record, onAuxClick: record }
      return <li key={source.platform_code + '/' + source.external_key} data-primary={main || undefined}>
        <div className={styles.storeHeader}>
          <strong><Icon size={17} aria-hidden />{label}</strong>
          {source === steam && <MarketField locale={locale} label={m.market} market={market} selection={selection} />}
        </div>
        <div className={styles.storeOffer}>
          <div>
            {state && <small>{state}</small>}
            {(free || quote?.amounts) && <div className={styles.storePrice}>{free ? <strong>{m.free}</strong>
              : quote?.amounts && <><GamePrice amount={quote.amounts} locale={locale} discount />
                {quote.state === 'zero_price' && <small>{m.zeroPrice}</small>}</>}</div>}
            {minimum && <small>{zh ? '近一年观测最低价' : 'Observed low, past year'} {money(minimum.amount, countries[market], locale, 'symbol')}</small>}
            {!state && !free && !quote?.amounts && !minimum && <small>{profile.release_state === 'upcoming'
              ? text[locale].upcoming : zh ? '暂无价格' : 'Price unavailable'}</small>}
          </div>
          {href && <ButtonLink size="compact" variant={main ? 'primary' : 'secondary'} href={href} {...visit}>
            {zh ? '前往商店' : 'Visit store'} <ArrowUpRightIcon size={14} aria-hidden />
          </ButtonLink>}
        </div>
      </li>
    })}</ul>
  </section>
}

export function ProfileSidebar({ profile, locale, ads, stacked, children }: Context & {
  ads: Delivery[]; stacked: boolean; children: React.ReactNode
}) {
  const zh = locale === 'zh'
  const tags = profile.taxonomy?.filter(term => term.role === 'tag') ?? []
  const stores = new Set(profile.sources.flatMap(source => [source.source_url?.replace(/\/$/, '')]))
  const links = profile.official_links?.filter(link => !stores.has(link.url.replace(/\/$/, '')))
  const stats = profile.statistics
  const number = new Intl.NumberFormat(locale)
  const statTitle = zh ? '访问统计' : 'Activity'
  const format = useWidePlacement(true) ? 'wide' : 'compact'
  const ad = <PromotionStrip locale={locale} ad={ads.find(item => item.placement === 'games.profile' && item.format === format)} />
  return <aside className={styles.sidebar}>
    {children}
    {tags.length > 0 && <section>
      <SectionHeader title={zh ? '分类与标签' : 'Classification & tags'} variant="compact" />
      <ul className={styles.tagLinks}>{tags.map(term => <li key={term.code}>
        <Link to={gamePath('directory', locale)} search={{ tags: term.code }}><Tag>{term.name}</Tag></Link>
      </li>)}</ul>
    </section>}
    {!stacked && ad}
    {!!links?.length && <section>
      <SectionHeader title={zh ? '相关链接' : 'Related links'} variant="compact" />
      <SiteOfficialLinks links={links} locale={locale} variant="footer" />
    </section>}
    {stacked && ad}
    {stats && <section>
      <SectionHeader title={statTitle} variant="compact" />
      <Table caption={statTitle} hideCaption size="compact" minInlineSize="0">
        <thead><tr><th scope="col">{zh ? '指标' : 'Metric'}</th><th scope="col" data-align="numeric">{zh ? '近 7 日' : '7 days'}</th><th scope="col" data-align="numeric">{zh ? '总计' : 'Total'}</th></tr></thead>
        <tbody>{[[zh ? '浏览' : 'Views', stats.detail_views, stats.total_detail_views],
          [zh ? '访问发行渠道' : 'Store visits', stats.outbound_clicks, stats.total_outbound_clicks]].map(([label, week, total]) =>
          <tr key={label}><th scope="row">{label}</th><td data-align="numeric">{number.format(Number(week))}</td><td data-align="numeric">{number.format(Number(total))}</td></tr>)}</tbody>
      </Table>
    </section>}
    {profile.related.length > 0 && <section>
      <SectionHeader title={zh ? '相似游戏' : 'Similar games'} variant="compact" />
      <div className={ranking.panel}><ul className={styles.related}>{profile.related.slice(0, 6).map(game => {
        const copy = displayCopy(game, locale)
        return <li key={game.public_id}>
          <Link to={entityPath('games', game.public_id, game.slug, locale)} preload={false}>
            <RankingCover cover={game.cover} />
            <strong lang={copy?.locale} title={copy?.name}>{copy?.name ?? game.public_id}</strong>
            <GameGenres game={game} plain />
          </Link>
        </li>
      })}</ul></div>
    </section>}
    {!profile.restricted && <Contributors kind="game" target={profile.public_id} />}
  </aside>
}
