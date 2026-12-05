import type { ReactNode } from 'react'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import type { MainSection } from './sections'
import styles from './main.module.scss'

const repository = 'https://github.com/librecosta/gofurry/blob/develop/apps/web/src/'

type SpecimenReference = {
  sources: readonly (readonly [label: string, path: string])[]
  usage: string
}

export function Specimen({ id, title, description, usage, children, surface, sources = [['Token source', 'styles/tokens.scss']] }: {
  id: MainSection
  title: string
  description: string
  usage: string
  children: ReactNode
  surface?: 'canvas'
  sources?: SpecimenReference['sources']
}) {
  return <section id={id} className={styles.specimen} data-gallery-section={id} data-surface={surface} aria-labelledby={id + '-title'}>
    <header className={styles.specimenHeader}>
      <h2 id={id + '-title'}>{title}</h2>
      <p>{description}</p>
    </header>
    {children}
    <SpecimenFooter sources={sources} usage={usage} />
  </section>
}

export function SpecimenFooter({ sources, usage }: SpecimenReference) {
  return <footer className={styles.specimenFooter}>
    {sources.map(([label, path]) => <a key={path} href={repository + path}>{label} <ArrowUpRightIcon size={12} aria-hidden="true" /></a>)}
    <details><summary>Usage example</summary><pre><code>{usage}</code></pre></details>
  </footer>
}
