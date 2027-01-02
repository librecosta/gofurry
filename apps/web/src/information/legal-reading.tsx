import { useLocation } from '@tanstack/react-router'
import { useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'
import type { Locale } from '../locale-path'
import { InternalLink, Link } from '../main/ui/actions'
import { Table } from '../main/ui/data-display'
import { Prose } from '../main/ui/reading'
import styles from './legal-reading.module.scss'

type Block = string
  | { heading: string; id: string }
  | { items: string[]; ordered?: boolean }
  | { headers: string[]; rows: string[][]; notices?: boolean }

export type LegalSection = { id: string; title: string; blocks: Block[] }

// The checked-in copy uses only emphasis and links within plain text.
function inline(text: string): ReactNode {
  return text.split(/(\*\*.+?\*\*|\[[^\]]+\]\([^)]+\))/g).map((part, index) => {
    if (part.startsWith('**')) return <strong key={index}>{inline(part.slice(2, -2))}</strong>
    const link = /^\[([^\]]+)\]\((https:\/\/[^)]+|mailto:[^)]+|\/(?!\/)[^)]+)\)$/.exec(part)
    return link ? <Link key={index} href={link[2]}>{inline(link[1])}</Link> : part
  })
}

function LegalBlock({ block, title, locale }: { block: Block; title: string; locale: Locale }) {
  if (typeof block === 'string') return <p>{inline(block)}</p>
  if ('heading' in block) return <h3 id={block.id} tabIndex={-1}>{block.heading}</h3>
  if ('items' in block) {
    const List = block.ordered ? 'ol' : 'ul'
    return <List>{block.items.map(item => <li key={item}>{inline(item)}</li>)}</List>
  }
  return <><Table caption={title} hideCaption size="compact" minInlineSize={block.headers.length === 3 ? '38rem' : '28rem'}>
    <thead><tr>{block.headers.map(header => <th key={header} scope="col">{inline(header)}</th>)}</tr></thead>
    <tbody>{block.rows.map(([name, ...cells]) => <tr key={name}>
      <th scope="row">{inline(name)}</th>
      {cells.map((cell, column) => <td key={block.headers[column + 1]}>{inline(cell)}</td>)}
    </tr>)}</tbody>
  </Table>
    {block.notices && <p><Link href="/License/THIRD_PARTY_NOTICES.txt" download>
      {locale === 'zh' ? '下载第三方版权和许可声明' : 'Download third-party notices and licenses'}
    </Link></p>}
  </>
}

const copy = {
  zh: { updated: '最后更新于', contents: '目录', languageTag: 'zh-CN' },
  en: { updated: 'Last updated', contents: 'Contents', languageTag: 'en-US' },
}

export function LegalReading({ locale, updatedOn, sections }: {
  locale: Locale
  updatedOn: string
  sections: readonly LegalSection[]
}) {
  const text = copy[locale]
  const pathname = useLocation({ select: location => location.pathname })
  const reducedMotion = useReducedMotion()
  const updated = new Intl.DateTimeFormat(text.languageTag, {
    dateStyle: 'long', timeZone: 'UTC',
  }).format(new Date(updatedOn))

  return <div className={styles.document}>
    <p className={styles.updated}>{text.updated} <time dateTime={updatedOn}>{updated}</time></p>
    <nav className={styles.contents} aria-labelledby="legal-contents-heading">
      <h2 id="legal-contents-heading">{text.contents}</h2>
      <ol role="list">
        {sections.map(({ id, title }, index) => <li key={id}>
          <InternalLink to={pathname} hash={id} variant="footer" preload={false}
            activeOptions={{ exact: true, includeHash: true }} activeProps={{ 'aria-current': 'location' }}
            hashScrollIntoView={{ behavior: reducedMotion ? 'instant' : 'smooth' }}
            onClick={event => {
              if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                document.getElementById(id)?.focus({ preventScroll: true })
              }
            }}>
            <span className={styles.number} aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{' '}{title}
          </InternalLink>
        </li>)}
      </ol>
    </nav>

    <LegalSections locale={locale} sections={sections} />
  </div>
}

function LegalSections({ sections, locale }: {
  locale: Locale
  sections: readonly LegalSection[]
}) {
  return <Prose width="available">
    {sections.map(({ id, title, blocks }, index) => <section key={id} aria-labelledby={id}>
      <h2 className={styles.heading} id={id} tabIndex={-1}>{index + 1}. {title}</h2>
      {blocks.map((block, offset) => <LegalBlock locale={locale} key={offset} block={block} title={title} />)}
    </section>)}
  </Prose>
}
