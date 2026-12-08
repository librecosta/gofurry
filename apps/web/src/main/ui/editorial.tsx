import { InternalLink, Link } from './actions'
import { MediaFrame, type MediaFrameProps } from './media-frame'
import styles from './editorial.module.scss'

type EditorialAction = { href: string; label: string; internal?: boolean }

export function SectionHeader({
  title, description, action, divider, variant = 'editorial', as: Heading = 'h2', id,
}: {
  title: string
  description?: string
  action?: EditorialAction
  divider?: boolean
  variant?: 'editorial' | 'compact'
  as?: 'h2' | 'h3' | 'h4'
  id?: string
}) {
  return <header className={styles.header} data-variant={variant} data-divider={divider || undefined}>
    <div className={styles.headerCopy}>
      <Heading id={id} className={styles.heading}>{title}</Heading>
      {description && <p>{description}</p>}
    </div>
    {action && <SectionAction {...action} />}
  </header>
}

export type MetadataItem = { text: string; dateTime?: string }

export function Metadata({ items }: { items: readonly MetadataItem[] }) {
  if (!items.length) return null
  return <p className={styles.metadata}>
    {items.map(({ text, dateTime }, index) => <span key={index}>
      {index > 0 && <span className={styles.separator} aria-hidden="true"> · </span>}
      {dateTime ? <time dateTime={dateTime}>{text}</time> : text}
    </span>)}
  </p>
}

type ContentCopy = { title: string; href?: string; summary?: string; metadata?: readonly MetadataItem[] }
type HeadingLevel = 'h2' | 'h3' | 'h4' | 'p'
type MediaCard = ContentCopy & { media: MediaFrameProps; as?: HeadingLevel }

function EntryCopy({ title, href, summary, metadata, as: Heading = 'h3', action }: ContentCopy & {
  as?: HeadingLevel
  action?: EditorialAction
}) {
  return <div className={styles.copy}>
    <Heading className={styles.title}>{href ? <Link className={styles.titleLink} variant="footer" href={href}>{title}</Link> : title}</Heading>
    {metadata && <Metadata items={metadata} />}
    {summary && <p className={styles.summary}>{summary}</p>}
    {action && <SectionAction {...action} />}
  </div>
}

export function OpenMediaCard({ media, ...copy }: MediaCard) {
  return <article className={styles.openCard}>
    <MediaFrame {...media} />
    <EntryCopy {...copy} />
  </article>
}

export function SoftIdentityCard({ logo, action, ...copy }: ContentCopy & {
  logo: Omit<MediaFrameProps, 'ratio' | 'fit'>
  action?: EditorialAction
  as?: HeadingLevel
}) {
  return <article className={styles.identityCard}>
    <MediaFrame {...logo} ratio="square" fit="contain" />
    <EntryCopy {...copy} action={action} />
  </article>
}

export function HorizontalMediaRow({ media, ...copy }: MediaCard) {
  return <article className={styles.mediaRow}>
    <MediaFrame {...media} />
    <EntryCopy {...copy} />
  </article>
}

export type NewsEntry = Omit<ContentCopy, 'metadata'> & {
  id: string
  source: string
  published: { text: string; dateTime: string }
  thumbnail?: MediaFrameProps
}

export function NewsList({ items, label, entryHeading = 'h3' }: {
  items: readonly NewsEntry[]
  label?: string
  entryHeading?: HeadingLevel
}) {
  return <ul className={styles.news} role="list" aria-label={label}>
    {items.map(({ id, ...item }) => <li key={id}><NewsItem {...item} as={entryHeading} /></li>)}
  </ul>
}

export function NewsItem({ source, published, thumbnail, as, ...copy }: Omit<NewsEntry, 'id'> & { as?: HeadingLevel }) {
  return <article className={styles.newsItem} data-thumbnail={!!thumbnail || undefined}>
    {thumbnail && <MediaFrame {...thumbnail} />}
    <EntryCopy {...copy} as={as} metadata={[{ text: source }, published]} />
  </article>
}

function SectionAction({ href, label, internal }: EditorialAction) {
  return internal
    ? <InternalLink className={styles.action} variant="section" to={href.split('?')[0]} href={href}>{label}</InternalLink>
    : <Link className={styles.action} variant="section" href={href}>{label}</Link>
}
