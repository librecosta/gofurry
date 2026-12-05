import { useCallback, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { cx } from '../../styles/classes'
import { Link } from './actions'
import actionStyles from './actions.module.scss'
import { Metadata, type MetadataItem } from './editorial'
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

type FigureImageProps = Pick<ComponentPropsWithoutRef<'img'>, 'width' | 'height' | 'loading' | 'decoding'> & {
  src: string
  alt: string
  errorLabel?: string
}

export function Figure({ caption, credit, ...image }: FigureImageProps & {
  caption?: string
  credit?: ReactNode
}) {
  const captionText = caption?.trim()
  const hasCredit = Boolean(credit)
  return <figure className={styles.figure}>
    <FigureImage key={image.src} {...image} />
    {(captionText || hasCredit) && <figcaption className={styles.caption}>
      {captionText && <span>{captionText}</span>}
      {hasCredit && <span className={styles.credit}>{credit}</span>}
    </figcaption>}
  </figure>
}

function FigureImage({ errorLabel = 'Image unavailable.', ...image }: FigureImageProps) {
  const [failed, setFailed] = useState(false)
  const checkImage = useCallback((element: HTMLImageElement | null) => {
    if (element?.complete && element.naturalWidth === 0) setFailed(true)
  }, [])

  return failed
    ? <div className={styles.imageError} role="status">{errorLabel}{image.alt && ' ' + image.alt}</div>
    : <img {...image} className={styles.figureImage} ref={checkImage} onError={() => setFailed(true)} />
}

export function SourceReference({ name, href, label = 'Source' }: { name: string; href: string; label?: string }) {
  return <span className={styles.source}>{label}{' '}<Link href={href}>{name}</Link></span>
}
