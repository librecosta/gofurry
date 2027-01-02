import { useRef, useState } from 'react'
import { getRouteApi, Link, useHydrated } from '@tanstack/react-router'
import { SegmentedControl } from '../../main/ui/choices'
import { DocumentScrollGauge } from '../../main/ui/document-scroll-gauge'
import type { ThemePreference } from '../../appearance'
import { mainSections } from './sections'
import { mainSectionViews, useMainTokenValues } from './main-sections'
import { MainAccount } from './main-account'
import { Layouts } from './main-layouts'
import styles from './main.module.scss'

const route = getRouteApi('/lab/ui/main')
const modes = [
  { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'System' },
] as const

export function MainGallery() {
  const hydrated = useHydrated()
  const section = route.useSearch().section ?? mainSections[0][0]
  const content = route.useLoaderData()
  const [appearance, setAppearance] = useState<ThemePreference>('light')
  const preview = useRef<HTMLElement>(null)
  const values = useMainTokenValues(preview, appearance)

  const appearancePicker = <SegmentedControl label="Preview appearance" choices={modes}
    value={appearance} onChange={setAppearance} />

  if (section === 'account') return <main ref={preview} data-ready={hydrated} data-main-preview-theme={appearance}>
    <MainAccount appearancePicker={appearancePicker} appearance={appearance} onAppearanceChange={setAppearance} />
  </main>

  if (section === 'layouts') {
    return <main ref={preview} data-ready={hydrated} data-main-preview-theme={appearance}>
      <Layouts appearancePicker={appearancePicker} appearance={appearance} onAppearanceChange={setAppearance} />
    </main>
  }

  const Section = mainSectionViews[section]
  const wide = ['timelines', 'game-profile', 'game-showcase', 'steam-rankings', 'collection-cards', 'editorial'].includes(section)
  return <><main className={styles.layout} data-wide={wide || undefined} ref={preview} data-ready={hydrated} data-main-preview-theme={appearance}>
    <aside className={styles.sidebar}>
      <nav aria-label="Main site foundations">
        <p className={styles.navTitle}>Foundations</p>
        {mainSections.map(([id, label]) => <Link key={id} to="/lab/ui/main" search={{ section: id }}
          className={id === 'components' ? styles.catalogLink : undefined}
          activeOptions={{ exact: true }} aria-current={section === id ? 'page' : undefined}>{label}</Link>)}
      </nav>
    </aside>
    <div className={styles.content}>
      <header className={styles.intro}>
        <div>
          <h1>Main site foundations</h1>
          <p>Modern Editorial · Open layouts, fine dividers and light cards for distinct stories.</p>
        </div>
        {appearancePicker}
      </header>

      <Section values={values} content={content} />
    </div>
  </main><DocumentScrollGauge label="Page scroll progress" /></>
}
