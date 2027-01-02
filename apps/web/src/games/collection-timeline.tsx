import type { Locale } from '../locale-path'
import { SegmentedControl } from '../main/ui/choices'
import { EmptyState } from '../main/ui/feedback'
import { SerpentineTimeline } from '../main/ui/serpentine-timeline'
import { datedTimelinePhases, timelinePhases, type Game, type GameTimeline } from './data'
import { GameCard } from './game-card'
import styles from './collection-detail.module.scss'

const headings = {
  en: { released: 'Released', released_unknown: 'Released · date unknown', upcoming_overdue: 'Planned date passed',
    upcoming: 'Upcoming', upcoming_tba: 'Upcoming · date TBA', unknown: 'Status unknown' },
  zh: { released: '已发行', released_unknown: '已发行 · 日期待考', upcoming_overdue: '原定发行时间已过',
    upcoming: '即将发行', upcoming_tba: '即将发行 · 时间待定', unknown: '状态待考' },
}
type Phase = GameTimeline['phase']

export function CollectionTimeline({ games, phase, onChange, locale }: {
  games: Game[]; phase: Phase; onChange: (phase: Phase) => void; locale: Locale
}) {
  const titles = headings[locale]
  const cards = games.flatMap(game => game.timeline?.phase === phase
    ? [<GameCard key={game.public_id} shape="timeline" game={{ ...game, timeline: game.timeline }} locale={locale} />]
    : [])
  return <section className={styles.phase} data-phase={phase} aria-labelledby="collection-phase">
    <div className={styles.toolbar}>
      <h2 id="collection-phase">{titles[phase]}</h2>
      <SegmentedControl label={locale === 'zh' ? '发行状态' : 'Release status'} value={phase} onChange={onChange}
        choices={timelinePhases.map(value => ({ value, label: titles[value] }))} />
    </div>
    {!cards.length ? <EmptyState title={locale === 'zh' ? '该发行状态下暂无游戏。' : 'No games with this release status.'} heading="p" />
      : datedTimelinePhases.some(dated => dated === phase)
        ? <SerpentineTimeline horizontalMediaRatio={460 / 215}>{cards}</SerpentineTimeline>
        : <div className={styles.undated}>{cards}</div>}
  </section>
}
