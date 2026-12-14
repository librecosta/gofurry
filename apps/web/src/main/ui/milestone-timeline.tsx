import styles from './milestone-timeline.module.scss'

type Milestone = { date: string; title: string; description: string }

export function MilestoneTimeline({ items }: { items: readonly Milestone[] }) {
  return <div className={styles.timeline}>
    <ol role="list">
      {items.map(({ date, title, description }) => <li key={date}>
        <time dateTime={date}>{date.replaceAll('-', '.')}</time>
        <h3>{title}</h3>
        <p>{description}</p>
      </li>)}
    </ol>
  </div>
}
