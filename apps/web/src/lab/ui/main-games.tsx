import { useState } from 'react'
import type { Locale } from '../../locale-path'
import { GameCard } from '../../games/game-card'
import type { Game } from '../../games/data'
import { GameShowcase, type ShowcaseSlide } from '../../games/game-showcase'
import { SteamRankings, type RankingRead } from '../../games/steam-rankings'
import { SegmentedControl } from '../../main/ui/choices'
import { SectionHeader } from '../../main/ui/editorial'
import { Specimen } from './main-specimen'
import artworks from './games-artwork.json'
import styles from './main-games.module.scss'

const region = 'INTL'
const variants = ['standard', 'offer', 'free', 'upcoming', 'released', 'added'] as const
const variantCopy = {
  en: ['Standard', 'Discount', 'Free', 'Coming soon', 'Recently released', 'Recently added'],
  zh: ['通用', '折扣', '免费', '即将发行', '最近发行', '最近收录'],
}
const genres = {
  adventure: ['Adventure', '冒险'], simulation: ['Simulation', '模拟'], puzzle: ['Puzzle', '解谜'],
  metroidvania: ['Metroidvania', '类银河战士恶魔城'], platformer: ['Platformer', '平台跳跃'],
  action: ['Action', '动作'], strategy: ['Strategy', '策略'], rpg: ['Role-playing', '角色扮演'],
}

function sample(index: number, locale: Locale): Game {
  const [app, en, zh, summary, zhSummary, category] = artworks[index % artworks.length]
  const appID = String(app)
  const root = 'https://cdn.akamai.steamstatic.com/steam/apps/' + appID
  const repeated = index >= artworks.length
  const tag = genres[category as keyof typeof genres]
  return {
    public_id: 'ggame9000' + String(index + 1).padStart(7, '0'), slug: 'gallery-game-' + String(index + 1).padStart(2, '0'),
    localizations: [
      { locale: 'en', name: String(en) + (repeated ? ' · Sample ' + (index + 1) : ''), summary: String(summary) },
      { locale: 'zh', name: String(zh) + (repeated ? ' · 样本 ' + (index + 1) : ''), summary: String(zhSummary) },
    ],
    first_published_at: '2026-11-24', cover: { thumbnail_url: root + '/header.jpg' },
    portrait: { full_url: root + '/library_600x900.jpg' }, background: { full_url: root + '/library_hero.jpg' },
    editorial_tags: [{ code: String(category), name: tag[locale === 'zh' ? 1 : 0] }],
    genres: [String(category)], platforms: [{ platform_code: 'steam', external_key: appID }],
    systems: index % 3 === 0 ? ['windows', 'macos', 'linux'] : ['windows'], release_state: 'released',
    heat_score: 186 - (index % 24) * 9,
    price_summary: { platform: 'steam', app_id: appID, store_country: 'us', state: 'priced', confirmed_at: '',
      amounts: { currency: 'USD', initial: 1999, final: 1999, discount_percent: 0 } },
  }
}

function release(game: Game, locale: Locale, day: string, upcoming: boolean): Game {
  return { ...game, release_state: upcoming ? 'upcoming' : 'released', release: {
    platform: 'steam', app_id: game.platforms[0].external_key, text: '', precision: 'day', day, locale: locale === 'zh' ? 'zh-cn' : 'en',
  } }
}

function localePicker(locale: Locale, onChange: (locale: Locale) => void) {
  return <SegmentedControl label="Specimen language" value={locale} onChange={onChange}
    choices={[{ value: 'en', label: 'English' }, { value: 'zh', label: '中文' }]} />
}

export function GameCards() {
  const [locale, setLocale] = useState<Locale>('en')
  const [variant, setVariant] = useState<typeof variants[number]>('standard')
  const base = [sample(0, locale), sample(1, locale), sample(2, locale)]
  base[0].editorial_tags.push({ code: 'platformer', name: genres.platformer[locale === 'zh' ? 1 : 0] })
  base[0].genres.push('platformer')
  base[2].platforms.push({ platform_code: 'website', external_key: 'gallery' }, { platform_code: 'gog', external_key: 'gallery' })
  const games = base.map((game, index) => {
    if (variant === 'free') return { ...game, free_distribution: true }
    if (variant === 'offer' && game.price_summary?.amounts) return { ...game, price_summary: {
      ...game.price_summary, amounts: { ...game.price_summary.amounts, final: [499, 799, 999][index], discount_percent: [75, 60, 50][index] },
    } }
    if (variant === 'upcoming') return release(game, locale, '2027-03-18', true)
    if (variant === 'released') return release(game, locale, '2026-12-07', false)
    return game
  })
  const sparse: Game = { ...sample(5, locale), cover: undefined, editorial_tags: [], genres: [],
    platforms: [], price_summary: undefined, systems: [] }
  const long = sample(12, locale)
  long.localizations = long.localizations.map(item => ({ ...item, name: item.name +
    (item.locale === 'zh' ? '——完整冒险收藏版与月下故事合集' : ' — Complete Adventure Collection and Stories Under the Moon') }))
  return <Specimen id="game-cards" title="Game cards" description="Official Steam artwork with sample prices, dates and heat."
    usage={'<GameCard game={game} locale="en" region="INTL" shape="row" presentation="trending" />'}
    sources={[[ 'GameCard', 'games/game-card.tsx' ]]}>
    <div className={styles.stage} lang={locale}>
      {localePicker(locale, setLocale)}
      <section>
        <SectionHeader title="Horizontal Game Card" as="h3" />
        <SegmentedControl label="Card state" value={variant} onChange={setVariant}
          choices={variants.map((value, index) => ({ value, label: variantCopy[locale][index] }))} />
        <div className={styles.cards}>{games.map(game => <GameCard key={game.public_id} game={game} locale={locale} region={region}
          presentation={variant === 'standard' ? undefined : variant} />)}</div>
      </section>
      <section>
        <SectionHeader title="Compact Game Row · Inset" as="h3" />
        <div className={styles.pair}>
          <div><SectionHeader title={locale === 'zh' ? '热门' : 'Trending'} as="h4" variant="compact" />
            {base.map((game, index) => <GameCard key={game.public_id} game={game} locale={locale} region={region} shape="row" rank={index + 1} presentation="trending" />)}</div>
          <div><SectionHeader title={locale === 'zh' ? '即将发行' : 'Coming Soon'} as="h4" variant="compact" />
            {[base[0], base[1], long].map(game => <GameCard key={game.public_id} game={release(game, locale, '2027-03-18', true)} locale={locale} region={region} shape="row" presentation="upcoming" />)}</div>
        </div>
      </section>
      <section>
        <SectionHeader title="Portrait Game Card" as="h3" />
        <div className={styles.portraits}>{base.map(game => <GameCard key={game.public_id} game={game} locale={locale} region={region} shape="vertical" />)}</div>
      </section>
      <section>
        <SectionHeader title="Long titles and missing data" as="h3" />
        <div className={styles.cards}>{[long, sparse].map(game => <GameCard key={game.public_id} game={game} locale={locale} region={region} />)}</div>
      </section>
    </div>
  </Specimen>
}

export function ShowcaseSpecimen() {
  const [locale, setLocale] = useState<Locale>('en')
  const [sponsorship, setSponsorship] = useState<'editorial' | 'sponsored'>('editorial')
  const featured = sample(2, locale)
  featured.genres.push('strategy')
  featured.editorial_tags.push({ code: 'strategy', name: genres.strategy[locale === 'zh' ? 1 : 0] })
  const released = release(sample(0, locale), locale, '2026-12-07', false)
  const items: ShowcaseSlide[] = [
    { position: 1, source: 'released', game: released },
    { position: 2, source: 'manual', game: { ...sample(1, locale), free_distribution: true } },
    { position: 3, source: sponsorship === 'sponsored' ? 'sponsored' : 'growth', game: featured },
    { position: 4, source: 'upcoming', game: release(sample(3, locale), locale, '2027-03-18', true) },
  ]
  return <Specimen id="game-showcase" title="Game Showcase" description="Four official Steam backgrounds with an eight-second dwell."
    usage={'<GameShowcase items={showcase} locale="en" region="INTL" />'}
    sources={[[ 'GameShowcase', 'games/game-showcase.tsx' ], ['LiquidCarousel', 'main/ui/banner-carousel.tsx']]}>
    <div className={styles.stage} lang={locale}><div className={styles.controls}>{localePicker(locale, setLocale)}
      <SegmentedControl label="Third slide treatment" value={sponsorship} onChange={setSponsorship} choices={[
        { value: 'editorial', label: locale === 'zh' ? '玩家增长' : 'Rising on Steam' },
        { value: 'sponsored', label: locale === 'zh' ? '赞助推广' : 'Sponsored' },
      ]} />
      </div>
      <GameShowcase items={items} locale={locale} region={region} preview />
    </div>
  </Specimen>
}

const fixtureRankings: RankingRead = async (kind, query) => {
  const locale = query.get('locale') === 'zh' ? 'zh' : 'en'
  const sort = query.get('sort')
  const after = Number(query.get('after')) || 0
  const market = query.get('market') === 'cn' ? 'cn' : query.get('market') === 'hk' ? 'hk' : 'us'
  const currency = { cn: 'CNY', us: 'USD', hk: 'HKD' }[market] as 'CNY' | 'USD' | 'HKD'
  const budget = Number(query.get('budget')) || 500
  return {
    items: Array.from({ length: 15 }, (_, row) => {
      const index = after + row
      const game = sample(kind === 'market' ? (index + 5) % artworks.length : index, locale)
      const latest = 18642 - index * 286
      const final = sort === 'budget' ? Math.floor(budget * (row + 5) / 20)
        : (sort === 'price' ? 2600 - row * 90 : 600 + row * 50) * (market === 'us' ? 1 : 5)
      const initial = sort === 'discount' ? final * (row < 4 ? 4 : row < 8 ? 3 : 2) : final
      return { ...game, latest, observed_peak_30d: latest + 4000 - index * 12, observed_average_30d: latest * .81,
        quote: { ...game.price_summary!, store_country: market, amounts: {
          currency, initial, final, discount_percent: Math.round(100 * (initial - final) / initial),
        } } }
    }),
    after: kind === 'players' && after < 45 ? String(after + 15) : undefined,
  }
}

export function RankingsSpecimen() {
  const [locale, setLocale] = useState<Locale>('en')
  return <Specimen id="steam-rankings" title="Steam Rankings" description="Flush game rows with sample player counts and quotes in CNY, USD and HKD."
    usage={'<SteamRankings locale="en" region="INTL" />'} sources={[[ 'SteamRankings', 'games/steam-rankings.tsx' ]]}>
    <div className={styles.stage} lang={locale}>{localePicker(locale, setLocale)}
      <SteamRankings locale={locale} region={region} read={fixtureRankings} />
    </div>
  </Specimen>
}
