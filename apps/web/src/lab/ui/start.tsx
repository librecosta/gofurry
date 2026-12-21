import { getRouteApi, Link } from '@tanstack/react-router'
import { useStartPreferences } from '../../start/preferences'
import { startMaterials } from '../../start/start-materials'
import { ColorThemePicker } from '../../start/ui/color-theme-picker'
import { StartSegmentedControl } from '../../start/ui/choice'
import { StartAccount } from './start-account'
import { startSections } from './sections'
import { materialLabels, startSectionViews } from './start-sections'
import styles from './start.module.scss'

const route = getRouteApi('/lab/ui/start')
const materials = startMaterials.map(value => ({ value, label: materialLabels[value] }))

export function StartGallery() {
  const section = route.useSearch().section ?? startSections[0][0]
  const { theme, setTheme, startMaterial, setStartMaterial, colorTheme, setColorTheme } = useStartPreferences()
  if (section === 'account') return <StartAccount />
  const Section = startSectionViews[section]
  return <div className={styles.layout} data-start-gallery>
    <aside className={styles.sidebar}>
      <nav aria-label="Start components">
        {startSections.map(([id, label]) => <Link key={id} to="/lab/ui/start" search={{ section: id }}
          activeOptions={{ exact: true }} aria-current={section === id ? 'page' : undefined}>{label}</Link>)}
      </nav>
      <Link reloadDocument to="/start">Open Start ↗</Link>
    </aside>
    <main className={styles.content}>
      <header className={styles.intro}>
        <h1>Start UI Gallery</h1>
        <p>Inspect the controls and materials used on the Start page.</p>
        <div className={styles.previewControls}>
          <fieldset><legend>Appearance</legend>
            <StartSegmentedControl label="Preview theme" value={theme} onChange={setTheme}
              choices={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
          </fieldset>
          <fieldset className={styles.materialControl}><legend>Material</legend>
            <StartSegmentedControl label="Preview material" value={startMaterial} onChange={setStartMaterial} choices={materials} wrap />
          </fieldset>
          <fieldset className={styles.colorControl}><legend>Color Theme</legend>
            <ColorThemePicker label="Preview color theme" value={colorTheme} onChange={setColorTheme} />
          </fieldset>
        </div>
      </header>
      <Section />
    </main>
  </div>
}
