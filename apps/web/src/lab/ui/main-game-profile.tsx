import { useState } from 'react'
import { GameProfileComposition, type ReadyProfile } from '../../games/profile'
import { countries, type ProfileTab, type Quote } from '../../games/profile-data'
import { readGameGallery } from '../../games/profile-load'
import { SegmentedControl } from '../../main/ui/choices'
import type { ContentSamples } from './content-samples'
import { Specimen } from './main-specimen'

const scenarios = [
  { value: 'published', label: 'Published' }, { value: 'standard', label: 'Standard price' }, { value: 'free', label: 'Free' },
  { value: 'offer', label: 'Discount' }, { value: 'planned', label: 'Upcoming' }, { value: 'multiple', label: 'Multiple channels' },
] as const
type Scenario = typeof scenarios[number]['value']

function specimenPage(page: ReadyProfile, scenario: Scenario): ReadyProfile {
  const profile = page.profile
  const prices: Quote[] = Object.entries(countries).map(([key, currency]) => ({
    locale: 'en', store_country: key as Quote['store_country'], currency,
    state: scenario === 'free' ? 'free' : 'priced', observed_at: '', confirmed_at: '',
    amounts: scenario === 'free' ? null : { currency, initial: 1999, final: scenario === 'offer' ? 999 : 1999, discount_percent: scenario === 'offer' ? 50 : 0 },
  }))
  const channels = profile.sources.map(source => ({ ...source, interaction_key: undefined,
    ...(source.platform_code === 'steam' && ['standard', 'free', 'offer', 'planned'].includes(scenario)
      ? { free_distribution: scenario === 'free', quotes: scenario === 'planned' ? [] : prices, price_minimums: undefined } : {}),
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
  const sample = content?.gameProfile
  return <Specimen id="game-profile" title="Game Profile" description="Published profile data with selectable release and distribution examples."
    sources={ [['Composition', 'games/profile.tsx'], ['Identity and distribution', 'games/profile-sections.tsx'],
      ['Media browser', 'games/profile-published-gallery.tsx'], ['Game information', 'games/profile-rich-details.tsx']] }
    usage={'<GameProfileComposition page={page} tab={tab} onTabChange={setTab} loadMedia={loadMedia} />'}>
    {sample ? <>
      <SegmentedControl label="Profile scenario" choices={scenarios} value={scenario} onChange={setScenario} />
      <GameProfileComposition page={specimenPage(sample, scenario)} tab={tab} onTabChange={setTab}
        loadMedia={after => readGameGallery({ data: { id: sample.id, locale: sample.locale, region: sample.region, after } })} />
    </> : <p>No published profile is currently available.</p>}
  </Specimen>
}
