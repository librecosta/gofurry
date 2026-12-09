import { useState } from 'react'
import type { Locale } from '../../locale-path'
import { GameCard } from '../../games/game-card'
import { datedTimelinePhases, type Game, type GameTimeline } from '../../games/data'
import { SegmentedControl } from '../../main/ui/choices'
import { SectionHeader } from '../../main/ui/editorial'
import { SerpentineTimeline } from '../../main/ui/serpentine-timeline'
import { TimelineMarker } from '../../main/ui/timeline-marker'
import { galleryGame } from './main-games'
import { Specimen } from './main-specimen'
import styles from './main-timelines.module.scss'

const asOf = '2026-12-10'
const artworkSamples = [0, 1, 2, 3, 11, 15, 6, 7, 8, 19, 10]
const timeline: GameTimeline[] = [
  { phase: 'released', chronology: { source: 'release', precision: 'day', window_start: '2019-07-30', window_end: '2019-07-30' } },
  { phase: 'released', chronology: { source: 'early_access', precision: 'month', window_start: '2020-03-01', window_end: '2020-03-31' } },
  { phase: 'released', chronology: { source: 'release', precision: 'quarter', window_start: '2021-04-01', window_end: '2021-06-30' } },
  { phase: 'released', chronology: { source: 'release', precision: 'year', window_start: '2022-01-01', window_end: '2022-12-31', inferred: true } },
  { phase: 'released', chronology: { source: 'release', precision: 'day', window_start: '2023-03-30', window_end: '2023-03-30' } },
  { phase: 'released_unknown' },
  { phase: 'upcoming_overdue', chronology: { source: 'planned_release', precision: 'month', window_start: '2026-11-01', window_end: '2026-11-30' } },
  { phase: 'upcoming', chronology: { source: 'planned_release', precision: 'quarter', window_start: '2027-01-01', window_end: '2027-03-31' } },
  { phase: 'upcoming', chronology: { source: 'planned_release', precision: 'year', window_start: '2028-01-01', window_end: '2028-12-31' } },
  { phase: 'upcoming_tba' },
  { phase: 'unknown' },
]
const titles = {
  released: ['Released', '已发行'], released_unknown: ['Released · date unknown', '已发行 · 日期未知'],
  upcoming_overdue: ['Overdue releases', '已过预计发行时间'], upcoming: ['Upcoming', '即将发行'],
  upcoming_tba: ['Release date TBD', '发行日期待定'], unknown: ['Release status unknown', '发行状态未知'],
}

function sampleCards(locale: Locale) {
  return timeline.map((timing, index) => {
    const game: Game & { timeline: GameTimeline } = { ...galleryGame(artworkSamples[index], locale), timeline: timing }
    if (index === 0) {
      game.genres.push('platformer')
      game.editorial_tags.push({ code: 'platformer', name: locale === 'zh' ? '平台跳跃' : 'Platformer' })
    }
    if (index === 2) game.localizations = game.localizations.map(item => ({
      ...item,
      name: item.name + (item.locale === 'zh' ? ' — 特别收藏版与群岛探险故事选集' : ' — Special Collector’s Edition and Stories from the Archipelago'),
      summary: item.locale === 'zh'
        ? '在宁静的山谷里经营农场，探索矿洞，和居民一起庆祝四季。沿着山路和海岸散步，发现你尚未见过的小镇故事。'
        : 'Build a farm in a quiet valley, explore the mines, and celebrate the changing seasons with the townspeople. Follow the roads and shoreline to discover more of the valley.',
    }))
    if (index === 5) game.localizations = game.localizations.map(({ locale, name }) => ({ locale, name }))
    if (index === 10) game.cover = undefined
    return game
  })
}

export function Timelines() {
  const [locale, setLocale] = useState<Locale>('en')
  const [width, setWidth] = useState('wide')
  const [length, setLength] = useState('8')
  const [motion, setMotion] = useState<'flow' | 'static'>('flow')
  const games = sampleCards(locale)
  const phaseSection = (phase: GameTimeline['phase']) => {
    const cards = games.filter(game => game.timeline.phase === phase).map(game =>
      <GameCard key={game.public_id} shape="timeline" game={game} locale={locale} region="INTL" />)
    return <section className={styles.phase} data-phase={phase}>
      <SectionHeader title={titles[phase][locale === 'zh' ? 1 : 0]} as="h4" />
      {datedTimelinePhases.some(dated => dated === phase)
        ? <SerpentineTimeline>{cards}</SerpentineTimeline>
        : <div className={styles.undated}>{cards}</div>}
    </section>
  }

  return <Specimen id="timelines" title="Timelines"
    description="Official game artwork with sample chronology for every release phase."
    usage={'<SerpentineTimeline>{cards}</SerpentineTimeline>\n<TimelineMarker date={asOfDate} locale={locale} />'}
    sources={[
      ['SerpentineTimeline', 'main/ui/serpentine-timeline.tsx'],
      ['TimelineMarker', 'main/ui/timeline-marker.tsx'],
      ['GameCard', 'games/game-card.tsx'],
    ]}>
    <div className={styles.examples}>
      <section className={styles.phase} aria-label="Serpentine geometry">
        <SectionHeader title="Serpentine geometry" as="h3" />
        <div className={styles.controls}>
          <SegmentedControl label="Container width" value={width} onChange={setWidth} choices={[
            { value: 'wide', label: 'Wide' }, { value: 'medium', label: 'Medium' }, { value: 'narrow', label: 'Narrow' },
          ]} />
          <SegmentedControl label="Nodes" value={length} onChange={setLength} choices={
            ['1', '2', '3', '6', '8'].map(value => ({ value, label: value }))
          } />
          <SegmentedControl label="Connection motion" value={motion} onChange={setMotion} choices={[
            { value: 'flow', label: 'Flow' }, { value: 'static', label: 'Static' },
          ]} />
        </div>
        <div className={styles.preview} data-width={width}>
          <SerpentineTimeline motion={motion}>
            {Array.from({ length: Number(length) }, (_, index) => <span className={styles.node} key={index + 1}>{index + 1}</span>)}
          </SerpentineTimeline>
        </div>
      </section>
      <section className={styles.phase} lang={locale}>
        <SectionHeader title={locale === 'zh' ? '时间分隔' : 'Timeline markers'} as="h3" />
        <TimelineMarker date={asOf} locale={locale} />
        <div className={styles.preview} data-width="narrow"><TimelineMarker date={asOf} locale={locale} variant="open" /></div>
      </section>
      <section className={styles.phase} lang={locale} aria-label={locale === 'zh' ? '发行时间线示例' : 'Release timeline example'}>
        <SectionHeader title={locale === 'zh' ? '发行时间线示例' : 'Release timeline example'} as="h3" />
        <SegmentedControl label="Specimen language" value={locale} onChange={setLocale} choices={[
          { value: 'en', label: 'English' }, { value: 'zh', label: '中文' },
        ]} />
        {phaseSection('released')}
        {phaseSection('released_unknown')}
        <TimelineMarker date={asOf} locale={locale} />
        {phaseSection('upcoming_overdue')}
        {phaseSection('upcoming')}
        {phaseSection('upcoming_tba')}
        {phaseSection('unknown')}
      </section>
    </div>
  </Specimen>
}
