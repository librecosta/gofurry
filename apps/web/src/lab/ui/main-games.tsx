import { useState } from 'react'
import type { Locale } from '../../locale-path'
import { GameCard } from '../../games/game-card'
import { CollectionCard } from '../../games/collection-card'
import collectionGrid from '../../games/collection-grid.module.scss'
import type { CollectionSummary, Game } from '../../games/data'
import { GameShowcase, type ShowcaseSlide } from '../../games/game-showcase'
import { GenreLinks } from '../../games/genre-links'
import { genrePalette, genrePalettes } from '../../games/genre-palette'
import { SteamRankings, type RankingRead } from '../../games/steam-rankings'
import { ChannelNavigation } from '../../main/channel-navigation'
import { categoricalPalettes } from '../../main/ui/categorical-colors'
import { SegmentedControl } from '../../main/ui/choices'
import { Tag } from '../../main/ui/data-display'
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
const genreLabels = {
  'visual-novel': ['Visual Novel', '视觉小说'], 'interactive-fiction': ['Interactive Fiction', '互动文字'],
  rpg: ['RPG', '角色扮演'], adventure: ['Adventure', '冒险探索'], survival: ['Survival', '生存'],
  action: ['Action', '动作'], shooter: ['Shooter', '射击'], fighting: ['Fighting', '格斗'],
  platformer: ['Platformer', '平台跳跃'], racing: ['Racing', '竞速'], sports: ['Sports', '体育'],
  simulation: ['Simulation', '模拟'], management: ['Management', '经营'], sandbox: ['Sandbox', '沙盒建造'],
  strategy: ['Strategy', '策略'], puzzle: ['Puzzle', '解谜'], 'card-game': ['Card Game', '卡牌'],
  'board-game': ['Board Game', '桌游'], party: ['Party', '派对'], idle: ['Idle', '放置'],
  casual: ['Casual', '休闲'], rhythm: ['Rhythm', '音乐节奏'],
} as const satisfies Record<keyof typeof genrePalettes, readonly [string, string]>

function sample(index: number, locale: Locale): Game {
  const [app, en, zh, summary, zhSummary, sourceCategory] = artworks[index % artworks.length]
  const appID = String(app)
  const root = 'https://cdn.akamai.steamstatic.com/steam/apps/' + appID
  const repeated = index >= artworks.length
  const category = sourceCategory === 'metroidvania' ? 'action' : sourceCategory as keyof typeof genreLabels
  const tag = genreLabels[category]
  return {
    public_id: 'ggame9000' + String(index + 1).padStart(7, '0'), slug: 'gallery-game-' + String(index + 1).padStart(2, '0'),
    localizations: [
      { locale: 'en', name: String(en) + (repeated ? ' · Sample ' + (index + 1) : ''), summary: String(summary) },
      { locale: 'zh', name: String(zh) + (repeated ? ' · 样本 ' + (index + 1) : ''), summary: String(zhSummary) },
    ],
    first_published_at: '2026-11-24', cover: { thumbnail_url: root + '/header.jpg' },
    portrait: { full_url: root + '/library_600x900.jpg' }, background: { full_url: root + '/library_hero.jpg' },
    editorial_tags: [{ code: category, name: tag[locale === 'zh' ? 1 : 0] }],
    genres: [category], platforms: [{ platform_code: 'steam', external_key: appID }],
    systems: index % 3 === 0 ? ['windows', 'macos', 'linux'] : ['windows'], release_state: 'released',
    heat_score: 186 - (index % 24) * 9,
    price_summary: { platform: 'steam', app_id: appID, store_country: 'us', state: 'priced', confirmed_at: '',
      amounts: { currency: 'USD', initial: 1999, final: 1999, discount_percent: 0 } },
  }
}

export { sample as galleryGame }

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
  base[0].editorial_tags.push({ code: 'platformer', name: genreLabels.platformer[locale === 'zh' ? 1 : 0] })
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

export function CollectionCards() {
  const [locale, setLocale] = useState<Locale>('en')
  const [a, b, c, d, e, f] = [0, 1, 2, 3, 8, 5].map(index => {
    const { public_id, cover, portrait } = sample(index, locale)
    return { public_id, cover, portrait }
  })
  const collections: CollectionSummary[] = [
    {
      public_id: 'gcccccccccccccc1', slug: 'small-worlds', first_published_at: null, member_count: 12, preview_games: [a, b, { ...c, portrait: undefined }],
      localizations: [
        { locale: 'en', name: 'Small Worlds, Long Walks', summary: 'Take the scenic route through islands, forests and towns where the best discoveries happen away from the main path. These games invite you to explore at your own pace and linger a little longer.' },
        { locale: 'zh', name: '小小世界，漫长旅途', summary: '穿过岛屿、森林和小镇，在主路之外寻找意外的风景。在这些游戏里，你可以按自己的节奏探索，也可以在喜欢的地方多停留一会儿。' },
      ],
    },
    {
      public_id: 'gcccccccccccccc2', slug: 'after-the-last-train', first_published_at: null, member_count: 2, preview_games: [d, e],
      localizations: [
        { locale: 'en', name: 'After the Last Train: Stories from the Far Side of Town' },
        { locale: 'zh', name: '末班列车之后：关于远方、故乡与归途的游戏故事' },
      ],
    },
    {
      public_id: 'gcccccccccccccc3', slug: 'field-notes', first_published_at: null, member_count: 1, preview_games: [f],
      localizations: [
        { locale: 'en', name: 'Field Notes', summary: 'Bring a notebook and follow the small details.' },
        { locale: 'zh', name: '野外手记', summary: '带上笔记本，跟随沿途的小小线索。' },
      ],
    },
    {
      public_id: 'gcccccccccccccc4', slug: 'winter-archive', first_published_at: null, member_count: 0, preview_games: [],
      localizations: [{ locale: 'en', name: 'Winter Archive' }, { locale: 'zh', name: '冬日档案' }],
    },
    {
      public_id: 'gcccccccccccccc5', slug: 'tiny-worlds', first_published_at: null, member_count: 3, preview_games: [],
      localizations: [{ locale: 'en', name: 'Tiny Worlds' }, { locale: 'zh', name: '微缩世界' }],
    },
  ]
  return <Specimen id="collection-cards" title="Collection cards" description="Collection previews with official Steam artwork."
    usage={'<CollectionCard collection={collection} locale="en" region="INTL" />'}
    sources={[[ 'CollectionCard', 'games/collection-card.tsx' ]]}>
    <div className={styles.stage} lang={locale}>
      {localePicker(locale, setLocale)}
      <div className={collectionGrid.container}>
        <div className={collectionGrid.grid}>{collections.map(collection =>
          <CollectionCard key={collection.public_id} collection={collection} locale={locale} region={region} />)}</div>
      </div>
    </div>
  </Specimen>
}

export function GameGenreSpecimen() {
  const [locale, setLocale] = useState<Locale>('en')
  const language = locale === 'zh' ? 1 : 0
  const genres = Object.entries(genreLabels).map(([code, names]) => ({ code, name: names[language] }))
  const groups = categoricalPalettes.map(palette => ({
    palette,
    genres: genres.filter(genre => genrePalette(genre.code) === palette),
  }))

  return <Specimen id="game-genres" title="Game genres and navigation"
    description="Resize the browser to preview the compact Random Game action."
    usage={'<GenreLinks genres={genres} locale={locale} region={region} />'}
    sources={[[ 'Core genre palettes', 'games/genre-palette.ts' ], [ 'GenreLinks', 'games/genre-links.tsx' ], [ 'ChannelNavigation', 'main/channel-navigation.tsx' ]]}>
    <div className={styles.stage} lang={locale}>
      {localePicker(locale, setLocale)}
      <section>
        <SectionHeader title={locale === 'zh' ? '22 项核心类型' : '22 core genres'} as="h3" />
        <dl className={styles.palettes}>{groups.map(({ palette, genres }) => <div key={palette}>
          <dt>{palette}</dt>
          <dd>{genres.map(genre => <Tag key={genre.code} palette={palette}>{genre.name}</Tag>)}</dd>
        </div>)}</dl>
      </section>
      <section>
        <SectionHeader title={locale === 'zh' ? '按游戏类型浏览' : 'Browse by Genre'} as="h3" />
        <GenreLinks genres={groups.map(group => group.genres[0])} locale={locale} region={region} />
      </section>
      <section>
        <SectionHeader title={locale === 'zh' ? '游戏频道导航' : 'Games channel navigation'} as="h3" />
        <ChannelNavigation pathname="/games" locale={locale} region={region} />
      </section>
    </div>
  </Specimen>
}

export function ShowcaseSpecimen() {
  const [locale, setLocale] = useState<Locale>('en')
  const [sponsorship, setSponsorship] = useState<'editorial' | 'sponsored'>('editorial')
  const featured = sample(2, locale)
  featured.genres.push('strategy')
  featured.editorial_tags.push({ code: 'strategy', name: genreLabels.strategy[locale === 'zh' ? 1 : 0] })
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
