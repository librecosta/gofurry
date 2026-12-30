import type { Delivery } from '../advertising/delivery'
import { Placement } from '../advertising/placement'
import { RestrictedContent } from '../main/content-access'
import type { MouseEvent } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { SteamLogoIcon } from '@phosphor-icons/react/dist/ssr/SteamLogo'
import { Contributors } from '../main/community/reviews'
import { entityPath } from '../catalog/public-path'
import { SiteOfficialLinks } from '../catalog/site-information'
import type { Locale } from '../locale-path'
import { ButtonLink, Link as ExternalLink } from '../main/ui/actions'
import { Table, Tag } from '../main/ui/data-display'
import { SectionHeader } from '../main/ui/editorial'
import { MediaFrame } from '../main/ui/media-frame'
import { SelectField } from '../main/ui/picker-fields'
import { SharePopover } from '../main/ui/share-popover'
import { gameOutbound } from '../navigation/site-interactions'
import { displayCopy, gamePath, stores } from './data'
import { GameCard, GameGenres, GamePlatforms, GamePrice } from './game-card'
import { text } from './messages'
import { profileCopy } from './profile-copy'
import { countries, type Country, marketOptions } from './markets'
import { marketOffer, money, profileMediaURL, sourceURL, utcDate, type Profile } from './profile-data'
import styles from './profile.module.scss'

type Context = { profile: Profile; locale: Locale }

export function releaseDate(profile: Profile, locale: Locale) {
  const { release } = profile
  if (release?.day) return <time dateTime={release.day}>{utcDate(release.day, locale)}</time>
  if (release && !['none', 'unknown', 'tba'].includes(release.precision)) return release.text || undefined
}

export function GameIdentity({ profile, locale, origin }: Context & { origin: string }) {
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
    {(display?.summary || statuses.length > 0) && <div className={styles.identityDetails}>
      {display?.summary && <p lang={display.locale}>{display.summary}</p>}
      {statuses.length > 0 && <ul>{statuses.map((item, i) => <li key={i}>{item}</li>)}</ul>}
    </div>}
    <div className={styles.share}>
      <SharePopover label={zh ? '分享游戏' : 'Share game'} title={title} url={url} locale={locale} />
    </div>
  </header>
}

export function DistributionChannels({ profile, locale, market, onMarketChange }: Context & {
  market: Country; onMarketChange: (value: Country) => void
}) {
  const zh = locale === 'zh'
  const m = profileCopy[locale]
  const steam = profile.sources.some(source => source.platform_code === 'steam' && source.active && !source.delisted && source.details?.type !== 'demo')
  if (!profile.sources.length) return null
  const primary = profile.sources.find(source => source.preferred && source.details?.type !== 'demo' && sourceURL(source)) ??
    profile.sources.find(source => source.details?.type !== 'demo' && sourceURL(source))
  return <section className={styles.distribution} aria-label={m.stores}>
    <div className={styles.railHeading}>
      <SectionHeader title={m.stores} variant="compact" />
      {steam && <SelectField label={m.market} hideLabel size="compact" options={marketOptions} value={market}
        onValueChange={value => { const next = marketOptions.find(option => option.value === value); if (next) onMarketChange(next.value) }} />}
    </div>
    <ul className={styles.stores}>{profile.sources.map(source => {
      const code = stores.find(item => item === source.platform_code)
      const label = source.channel_name || (code ? text[locale][code] : source.platform_code)
      const href = sourceURL(source)
      const { quote, minimum, free } = marketOffer(source, market)
      const main = source === primary
      const state = !source.active ? m.historical : source.delisted ? (zh ? '已停止销售' : 'Delisted') : source.details?.type === 'demo' ? (zh ? '试玩' : 'Demo') : undefined
      const record = (event: MouseEvent<HTMLAnchorElement>) => gameOutbound(profile.public_id, source.interaction_key, event)
      const visit = { target: '_blank',
        'aria-label': m.visit + ' ' + label, onClick: record, onAuxClick: record }
      return <li key={source.platform_code + '/' + source.external_key} data-primary={main || undefined}>
        <div className={styles.storeHeader}>
          <strong>{source.platform_code === 'steam' && <SteamLogoIcon size={16} aria-hidden />}{label}</strong>
          {state && <small>{state}</small>}
          {href && !main && <ExternalLink variant="footer" externalIcon href={href} {...visit}>{zh ? '前往' : 'Visit'}</ExternalLink>}
        </div>
        {(free || quote?.amounts) && <div className={styles.storePrice}>{free ? <strong>{m.free}</strong>
          : quote?.amounts && <><GamePrice amount={quote.amounts} locale={locale} discount />
            {quote.state === 'zero_price' && <small>{m.zeroPrice}</small>}</>}</div>}
        {minimum && <small>{zh ? '近一年观测最低价' : 'Observed low, past year'} {money(minimum.amount, countries[market], locale, 'symbol')}</small>}
        {href && main && <ButtonLink className={styles.storeCta} size="compact" href={href} {...visit}>
          {zh ? '前往商店' : 'Visit store'} <ArrowUpRightIcon size={14} aria-hidden />
        </ButtonLink>}
      </li>
    })}</ul>
  </section>
}

export function ProfileSidebar({ profile, locale, ads }: Context & { ads: Delivery[] }) {
  const zh = locale === 'zh'
  const tags = profile.taxonomy?.filter(term => term.role === 'tag') ?? []
  const stores = new Set(profile.sources.flatMap(source => [source.source_url?.replace(/\/$/, '')]))
  const links = profile.official_links?.filter(link => !stores.has(link.url.replace(/\/$/, '')))
  const stats = profile.statistics
  const number = new Intl.NumberFormat(locale)
  const statTitle = zh ? '访问统计' : 'Activity'
  const ad = <Placement items={ads} placement="games.profile" format="compact" tablet locale={locale} />
  const hasPrimary = profile.sources.length > 0 || tags.length > 0
  return <aside className={styles.sidebar}>
    {tags.length > 0 && <section>
      <SectionHeader title={zh ? '分类与标签' : 'Classification & tags'} variant="compact" />
      <ul className={styles.tagLinks}>{tags.map(term => <li key={term.code}>
        <Link to={gamePath('directory', locale)} search={{ tags: term.code }}><Tag>{term.name}</Tag></Link>
      </li>)}</ul>
    </section>}
    {hasPrimary && ad}
    {!!links?.length && <section>
      <SectionHeader title={zh ? '相关链接' : 'Related links'} variant="compact" />
      <SiteOfficialLinks links={links} locale={locale} variant="footer" />
    </section>}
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
      <ul className={styles.related}>{profile.related.slice(0, 6).map(game => <li key={game.public_id}>
        <GameCard game={game} locale={locale} shape="row" />
      </li>)}</ul>
    </section>}
    {!hasPrimary && ad}
    {!profile.restricted && <Contributors kind="game" target={profile.public_id} />}
  </aside>
}
