import type { ReactNode } from 'react'
import { cx } from '../../styles/classes'
import { Link } from './actions'
import actionStyles from './actions.module.scss'
import { Metadata, type MetadataItem } from './editorial'
import { MediaFrame, type MediaFrameProps } from './media-frame'
import tableStyles from './data-display.module.scss'
import styles from './reading.module.scss'

export function Prose({
  children, as: Container = 'div', width = 'reading', className, lang, 'aria-labelledby': labelledBy,
}: {
  children: ReactNode
  as?: 'div' | 'article'
  width?: 'reading' | 'available'
  className?: string
  lang?: string
  'aria-labelledby'?: string
}) {
  return <Container className={cx(styles.prose, tableStyles.proseTables, actionStyles.proseLinks, className)} data-width={width}
    lang={lang} aria-labelledby={labelledBy}>{children}</Container>
}

export function ArticleHeading({ title, lead, metadata, as: Heading = 'h1', id }: {
  title: string
  lead?: string
  metadata?: readonly MetadataItem[]
  as?: 'h1' | 'h2' | 'h3' | 'h4'
  id?: string
}) {
  return <header className={styles.articleHeading}>
    <Heading id={id}>{title}</Heading>
    {lead && <p className={styles.lead}>{lead}</p>}
    {metadata && <Metadata items={metadata} />}
  </header>
}

export function Figure({ media, caption, credit }: {
  media: MediaFrameProps
  caption?: ReactNode
  credit?: ReactNode
}) {
  return <figure className={styles.figure}>
    <MediaFrame {...media} />
    {(caption != null || credit != null) && <figcaption className={styles.caption}>
      {caption}
      {credit != null && <span className={styles.credit}>{credit}</span>}
    </figcaption>}
  </figure>
}

export function SourceReference({ name, href, label = 'Source' }: { name: string; href: string; label?: string }) {
  return <span className={styles.source}>{label}{' '}<Link href={href}>{name}</Link></span>
}
