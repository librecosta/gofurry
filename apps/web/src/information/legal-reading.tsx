import { useLocation } from '@tanstack/react-router'
import { useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'
import type { Locale } from '../locale-path'
import { InternalLink } from '../main/ui/actions'
import { Prose } from '../main/ui/reading'
import styles from './legal-reading.module.scss'

type LegalSection = { id: string; title: string; body: ReactNode }

export const pendingReview = { en: 'Pending formal legal review.', zh: '待正式法律审阅。' }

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
    <p className={styles.notice}>{pendingReview[locale]}</p>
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

    <LegalSections sections={sections} />
  </div>
}

export function LegalSections({ sections, idPrefix = '', headingLevel: Heading = 'h2' }: {
  sections: readonly LegalSection[]
  idPrefix?: string
  headingLevel?: 'h2' | 'h3'
}) {
  return <Prose>
    {sections.map(({ id, title, body }, index) => <section key={id} aria-labelledby={idPrefix + id}>
      <Heading className={styles.heading} id={idPrefix + id} tabIndex={-1}>{index + 1}. {title}</Heading>
      {body}
    </section>)}
  </Prose>
}
