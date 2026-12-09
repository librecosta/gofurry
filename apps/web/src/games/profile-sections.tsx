import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ShareNetworkIcon } from '@phosphor-icons/react/dist/ssr/ShareNetwork'
import { SteamLogoIcon } from '@phosphor-icons/react/dist/ssr/SteamLogo'
import { entityPath } from '../catalog/public-path'
import { SiteOfficialLinks } from '../catalog/site-information'
import type { Locale, Region } from '../locale-path'
import { IconButton, Link as ExternalLink } from '../main/ui/actions'
import { Table, Tag } from '../main/ui/data-display'
import { SectionHeader } from '../main/ui/editorial'
import { MediaFrame } from '../main/ui/media-frame'
import { SelectField } from '../main/ui/picker-fields'
import { gameOutbound } from '../navigation/site-interactions'
import { displayCopy, gamePath, stores } from './data'
import { GameCard, GameGenres, GamePlatforms, GamePrice } from './game-card'
import { text } from './messages'
import { profileCopy } from './profile-copy'
import { countries, money, profileMediaURL, sourceURL, utcDate, type Country, type Profile } from './profile-data'
import styles from './profile.module.scss'

type Context = { profile: Profile; locale: Locale; region: Region }

export const marketOptions = (Object.keys(countries) as Country[]).map(value => ({ value, label: value.toUpperCase() + ' / ' + countries[value] }))

export function releaseDate(profile: Profile, locale: Locale) {
  const { release } = profile
  if (release?.day) return <time dateTime={release.day}>{utcDate(release.day, locale)}</time>
  if (release && !['none', 'unknown', 'tba'].includes(release.precision)) return release.text || undefined
}

export function GameIdentity({ profile, locale, region }: Context) {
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
  const [shareStatus, setShareStatus] = useState('')
  async function share() {
    const url = new URL(entityPath('games', profile.public_id, profile.slug, locale, region), window.location.origin).href
    try {
      if (navigator.share) { await navigator.share({ title: display?.name, url }); return }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
    try {
      await navigator.clipboard.writeText(url)
      setShareStatus(zh ? '链接已复制' : 'Link copied')
    } catch { setShareStatus(zh ? '请从地址栏复制链接' : 'Copy the link from the address bar') }
  }
  return <header className={styles.identity} data-game-profile>
    <MediaFrame className={styles.identityCover} ratio="game" alt="" src={profileMediaURL(cover?.full_url)}
      fallbackSrc={profileMediaURL(cover?.thumbnail_url)} emptyLabel={zh ? '暂无封面' : 'No cover available'} loading="eager" />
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
      <IconButton aria-label={zh ? '分享游戏' : 'Share game'} onClick={() => void share()}><ShareNetworkIcon size={19} /></IconButton>
      {shareStatus && <span role="status">{shareStatus}</span>}
    </div>
  </header>
}

export function DistributionChannels({ profile, locale, region }: Context) {
  const zh = locale === 'zh'
  const m = profileCopy[locale]
  const [market, setMarket] = useState<Country>(region === 'CN' ? 'cn' : 'us')
  const steam = profile.sources.some(source => source.platform_code === 'steam' && source.active && !source.delisted && !source.demo)
  if (!profile.sources.length) return null
  return <section aria-label={m.stores}>
    <div className={styles.railHeading}>
      <SectionHeader title={m.stores} variant="compact" />
      {steam && <SelectField label={m.market} hideLabel size="compact" options={marketOptions} value={market}
        onValueChange={value => { const next = marketOptions.find(option => option.value === value); if (next) setMarket(next.value) }} />}
    </div>
    <ul className={styles.stores}>{profile.sources.map(source => {
      const code = stores.find(item => item === source.platform_code)
      const label = source.channel_name || (code ? text[locale][code] : source.platform_code)
      const href = sourceURL(source)
      const available = source.active && !source.delisted
      const quote = !source.demo && available ? source.quotes.find(item => item.store_country === market && item.currency === countries[market]) : undefined
      const minimum = !source.demo && available ? source.price_minimums?.[market] : undefined
      const free = available && !source.demo && (quote?.state === 'free' || source.free_distribution)
      const state = !source.active ? m.historical : source.delisted ? (zh ? '已停止销售' : 'Delisted') : source.demo ? (zh ? '试玩' : 'Demo') : undefined
      return <li key={source.platform_code + '/' + source.external_key} data-primary={source.preferred || undefined}>
        <div className={styles.storeHeader}>
          <strong>{source.platform_code === 'steam' && <SteamLogoIcon size={16} aria-hidden />}{label}</strong>
          {state && <small>{state}</small>}
          {href && <ExternalLink variant="footer" externalIcon href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
            aria-label={(source.demo ? m.watch : m.visit) + ' ' + label}
            onClick={event => gameOutbound(profile.public_id, source.interaction_key, event)}
            onAuxClick={event => gameOutbound(profile.public_id, source.interaction_key, event)}>{zh ? '前往' : 'Visit'}</ExternalLink>}
        </div>
        {(free || quote?.amounts) && <div className={styles.storePrice}>{free ? <strong>{m.free}</strong>
          : quote?.amounts && <><GamePrice amount={quote.amounts} locale={locale} discount />
            {quote.state === 'zero_price' && <small>{m.zeroPrice}</small>}</>}</div>}
        {minimum && <small>{zh ? '近一年观测最低价' : 'Observed low · past year'} {money(minimum.amount, countries[market], locale, 'symbol')}</small>}
      </li>
    })}</ul>
  </section>
}

export function ProfileSidebar({ profile, locale, region }: Context) {
  const zh = locale === 'zh'
  const tags = profile.taxonomy?.filter(term => term.role === 'tag') ?? []
  const stores = new Set(profile.sources.flatMap(source => [source.source_url?.replace(/\/$/, '')]))
  const links = profile.official_links?.filter(link => !stores.has(link.url.replace(/\/$/, '')))
  const stats = profile.statistics
  const number = new Intl.NumberFormat(locale)
  const statTitle = zh ? '访问统计' : 'Activity'
  return <aside className={styles.sidebar}>
    {tags.length > 0 && <section>
      <SectionHeader title={zh ? '分类与标签' : 'Classification & tags'} variant="compact" />
      <ul className={styles.tagLinks}>{tags.map(term => <li key={term.code}>
        <Link to={gamePath('directory', locale, region)} search={{ tags: term.code }}><Tag>{term.name}</Tag></Link>
      </li>)}</ul>
    </section>}
    {!!links?.length && <section>
      <SectionHeader title={zh ? '官方链接' : 'Official links'} variant="compact" />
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
        <GameCard game={game} locale={locale} region={region} shape="row" />
      </li>)}</ul>
    </section>}
  </aside>
}
