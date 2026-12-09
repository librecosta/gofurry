import type { Locale, Region } from '../locale-path'
import { SectionHeader } from '../main/ui/editorial'
import { SerpentineTimeline } from '../main/ui/serpentine-timeline'
import { TimelineMarker } from '../main/ui/timeline-marker'
import { datedTimelinePhases, type Game, type GameTimeline } from './data'
import { GameCard } from './game-card'
import styles from './collection-detail.module.scss'

const past = ['released', 'released_unknown'] as const
const future = ['upcoming_overdue', 'upcoming', 'upcoming_tba'] as const
const headings = {
  en: { released: 'Released', released_unknown: 'Released · date unknown', upcoming_overdue: 'Planned date passed',
    upcoming: 'Upcoming', upcoming_tba: 'Upcoming · date TBA', unknown: 'Status unknown' },
  zh: { released: '已发行', released_unknown: '已发行 · 日期待考', upcoming_overdue: '原定发行时间已过',
    upcoming: '即将发行', upcoming_tba: '即将发行 · 时间待定', unknown: '状态待考' },
}
type Phase = GameTimeline['phase']

export function CollectionTimeline({ games, date, locale, region }: { games: Game[]; date: string; locale: Locale; region: Region }) {
  const groups = new Map<Phase, (Game & { timeline: GameTimeline })[]>()
  for (const game of games) {
    if (!game.timeline) continue
    const phase = game.timeline.phase
    const group = groups.get(phase) ?? []
    group.push({ ...game, timeline: game.timeline })
    groups.set(phase, group)
  }

  function section(phase: Phase) {
    const members = groups.get(phase)
    if (!members?.length) return null
    const heading = 'collection-phase-' + phase
    const cards = members.map(game => <GameCard key={game.public_id} shape="timeline" game={game} locale={locale} region={region} />)
    return <section key={phase} className={styles.phase} data-phase={phase} aria-labelledby={heading}>
      <SectionHeader id={heading} title={headings[locale][phase]} variant="compact" />
      {datedTimelinePhases.some(dated => dated === phase)
        ? <SerpentineTimeline horizontalMediaRatio={460 / 215}>{cards}</SerpentineTimeline>
        : <div className={styles.undated}>{cards}</div>}
    </section>
  }

  return <div className={styles.timeline}>
    {past.map(section)}
    {past.some(phase => groups.has(phase)) && future.some(phase => groups.has(phase)) && <TimelineMarker date={date} locale={locale} />}
    {future.map(section)}
    {section('unknown')}
  </div>
}
