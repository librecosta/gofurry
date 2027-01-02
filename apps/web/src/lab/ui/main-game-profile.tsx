import { useState } from 'react'
import { GameProfileComposition, type ReadyProfile } from '../../games/profile'
import { countries, type Country } from '../../games/markets'
import type { Insights, PriceDay, ProfileTab, Quote } from '../../games/profile-data'
import { readGameGallery } from '../../games/profile-load'
import { SegmentedControl } from '../../main/ui/choices'
import type { ContentSamples } from './content-samples'
import { Specimen } from './main-specimen'

const samplePrices = { cn: 4800, us: 1499, hk: 8200, tw: 43000, jp: 340000, de: 1499, br: 3999, tr: 999, ru: 79900, ar: 899 }

const histories = [
  { value: 'published', label: 'Published' }, { value: 'continuous', label: 'Continuous' },
  { value: 'sparse', label: 'Sparse' }, { value: 'gap', label: 'Missing interval' },
  { value: 'zero', label: 'Observed zero' }, { value: 'single', label: 'Single observation' },
] as const
type History = Exclude<typeof histories[number]['value'], 'published'>

function exampleHistory(history: History, app: string, market: Country, range: number): Insights {
  const currency = countries[market]
  const through = Date.UTC(2026, 11, 8)
  const day = (offset: number) => new Date(through - offset * 86400000).toISOString().slice(0, 10)
  const observations = Array.from({ length: Math.max(30, range) }, (_, offset) => offset)
    .filter(offset => history === 'single' ? offset === 0 : history === 'sparse' ? offset % 5 === 0
      : history !== 'gap' || offset < 8 || offset > 13)
  const read = (offset: number) => history === 'zero' && (offset === 0 || offset === 3) ? 0 : 93 + (offset * 13) % 52
  const playerDays = observations.map(offset => {
    const count = read(offset)
    return { day: day(offset), samples: 2, maximum: count, average: count ? count - 7 : 0, observed_at: day(offset) + 'T18:00:00Z' }
  })
  const covered = playerDays.filter(point => point.day >= day(29))
  const latest = playerDays[0]
  const listPrice = samplePrices[market]
  const priceDays: PriceDay[] = observations.filter(offset => offset < range).map(offset => {
    const discount = offset < 5 ? 25 : offset < 9 ? 0 : 50
    return { day: day(offset), observed_at: day(offset) + 'T13:00:00Z', observation_id: day(offset),
      state: 'priced', original: listPrice, final: Math.round(listPrice * (100 - discount) / 100), discount_percent: discount }
  })
  return { app_id: app, store_country: market, currency, range, ranges: [7, 30, 90, 365],
    from_day: day(range - 1), through_day: day(0),
    players: { latest: { count: latest.maximum, observed_at: latest.observed_at }, peak: Math.max(...covered.map(point => point.maximum)),
      average: Math.round(100 * covered.reduce((total, point) => total + point.average, 0) / covered.length) / 100, days: covered.length },
    player_days: playerDays.filter(point => point.day >= day(range - 1)), price_days: priceDays,
    price_changes: priceDays.flatMap((point, i) => {
      const previous = priceDays[i + 1]
      return previous && previous.final !== point.final ? [{ ...point, previous }] : []
    }), news: [], changes: [{ day: day(5), market, code: 'game_release_plan_changed', quality: 'observed',
      before: { state: 'upcoming', precision: 'year', year: 2027 }, after: { state: 'upcoming', precision: 'quarter', year: 2027, quarter: 1 } }],
  }
}

const scenarios = [
  { value: 'published', label: 'Published' }, { value: 'standard', label: 'Standard price' }, { value: 'free', label: 'Free' },
  { value: 'offer', label: 'Discount' }, { value: 'planned', label: 'Upcoming' }, { value: 'multiple', label: 'Multiple channels' },
] as const
type Scenario = typeof scenarios[number]['value']

function specimenPage(page: ReadyProfile, scenario: Scenario): ReadyProfile {
  const profile = page.profile
  const prices: Quote[] = (Object.keys(countries) as Country[]).flatMap(market => {
    const currency = countries[market]
    const initial = samplePrices[market]
    const free = scenario === 'free'
    if (free && market !== 'us' && market !== 'cn') return []
    const offer = scenario === 'offer'
    return [{
      locale: 'en', store_country: market, currency, state: free ? 'free' : 'priced', observed_at: '', confirmed_at: '',
      amounts: free ? null : { currency, initial, final: offer ? Math.floor(initial / 2) : initial, discount_percent: offer ? 50 : 0 },
    }]
  })
  const channels = profile.sources.map(source => ({ ...source, interaction_key: undefined,
    ...(source.platform_code === 'steam' && ['standard', 'free', 'offer', 'planned'].includes(scenario)
      ? { free_distribution: false, quotes: scenario === 'planned' ? [] : prices, price_minimums: undefined } : {}),
  }))
  if (scenario === 'multiple' && channels.some(source => source.external_key === '1055540') && !channels.some(source => source.platform_code === 'itch_io')) {
    channels.push({ platform_code: 'itch_io', external_key: 'a-short-hike', active: true, preferred: false, quotes: [],
      source_url: 'https://adamgryu.itch.io/a-short-hike', interaction_key: undefined })
  }
  return { ...page, profile: { ...profile, interactions: false, sources: channels,
    ...(scenario === 'planned' ? { release_state: 'upcoming', release: { platform: 'steam', app_id: '', text: '2027 Q1', precision: 'quarter', day: null, locale: 'en' } } : {}),
  } }
}

export function GameProfileSpecimen({ content }: { content?: ContentSamples }) {
  const [tab, setTab] = useState<ProfileTab>('overview')
  const [scenario, setScenario] = useState<Scenario>('published')
  const [history, setHistory] = useState<typeof histories[number]['value']>('continuous')
  const sample = content?.gameProfile
  return <Specimen id="game-profile" title="Game Profile" description="Published profile with social sharing and selectable release, distribution, and chart states."
    sources={ [['Composition', 'games/profile.tsx'], ['Identity and distribution', 'games/profile-sections.tsx'],
      ['Media browser', 'games/profile-published-gallery.tsx'], ['Social sharing', 'main/ui/share-popover.tsx'], ['Time series', 'main/ui/time-series-chart.tsx'], ['Insights', 'games/profile-insights.tsx'], ['Game information', 'games/profile-rich-details.tsx']] }
    usage={'<GameProfileComposition page={page} tab={tab} onTabChange={setTab} loadMedia={loadMedia} />'}>
    {sample ? <>
      <SegmentedControl label="Profile scenario" choices={scenarios} value={scenario} onChange={setScenario} />
      {tab === 'insights' && <SegmentedControl label="History example" choices={histories} value={history} onChange={setHistory} />}
      <GameProfileComposition page={specimenPage(sample, scenario)} tab={tab} onTabChange={setTab}
        insightSample={history === 'published' ? undefined : (app, market, range) => exampleHistory(history, app, market, range)}
        loadMedia={(after, signal) => readGameGallery({ signal, data: { id: sample.id, locale: sample.locale, after } })} />
    </> : <p>No published profile is currently available.</p>}
  </Specimen>
}
