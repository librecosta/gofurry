import { useRef, useState, type ReactElement } from 'react'
import { getRouteApi, Link } from '@tanstack/react-router'
import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { readTheme, type ThemePreference } from '../../appearance'
import { mainSections, type MainSection } from './sections'
import { mainSectionViews, useMainTokenValues } from './main-sections'
import { MainAccount } from './main-account'
import { Layouts } from './main-layouts'
import { ThemeSurface } from './main-theme-surface'
import styles from './main.module.scss'

const route = getRouteApi('/lab/ui/main')
const modes = [['light', 'Light'], ['dark', 'Dark'], ['system', 'System']] as const

export function MainGallery(): ReactElement {
  const section = route.useSearch().section ?? mainSections[0][0]
  return section === 'theme-surface' ? <ThemeSurface /> : <Foundations section={section} />
}

function Foundations({ section }: { section: Exclude<MainSection, 'theme-surface'> }) {
  const content = route.useLoaderData()
  const [appearance, setAppearance] = useState<ThemePreference>('light')
  const preview = useRef<HTMLElement>(null)
  const values = useMainTokenValues(preview, appearance)

  const appearancePicker = <RadioGroup aria-label="Preview appearance" className={styles.appearance} value={appearance}
    onValueChange={value => setAppearance(readTheme(value))}>
    {modes.map(([value, label]) => <Radio.Root key={value} value={value}>{label}</Radio.Root>)}
  </RadioGroup>

  if (section === 'account') return <main ref={preview} data-main-preview-theme={appearance}>
    <MainAccount appearancePicker={appearancePicker} appearance={appearance} onAppearanceChange={setAppearance} />
  </main>

  if (section === 'layouts') {
    return <main ref={preview} data-main-preview-theme={appearance}>
      <Layouts appearancePicker={appearancePicker} appearance={appearance} onAppearanceChange={setAppearance} />
    </main>
  }

  const Section = mainSectionViews[section]
  return <main className={styles.layout} ref={preview} data-main-preview-theme={appearance}>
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
          <p>Neutral Editorial for GoFurry’s international site.</p>
        </div>
        {appearancePicker}
      </header>

      <Section values={values} content={content} />
    </div>
  </main>
}
