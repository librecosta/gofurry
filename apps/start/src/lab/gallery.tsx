import { useState, useEffect } from 'react'
import { mainLink } from '../navigation'
import layout from './layout.module.scss'
import { useStartPreferences } from '../preferences'
import { startMaterials } from '../start-materials'
import { ColorThemePicker } from '../ui/color-theme-picker'
import { StartSegmentedControl } from '../ui/choice'
import { StartAccount } from './start-account'
import { startSections } from './sections'
import { materialLabels, startSectionViews } from './start-sections'
import styles from './start.module.scss'

function currentSection() {
  const value = new URLSearchParams(location.search).get('section')
  return startSections.find(([id]) => id === value)?.[0] ?? 'foundation'
}

const materials = startMaterials.map(value => ({ value, label: materialLabels[value] }))

export default function StartGallery() {
  const [section, setSection] = useState(currentSection)
  useEffect(() => {
    const change = () => setSection(currentSection())
    window.addEventListener('popstate', change)
    return () => window.removeEventListener('popstate', change)
  }, [])
  const { theme, setTheme, startMaterial, setStartMaterial, colorTheme, setColorTheme } = useStartPreferences()
  if (section === 'account' || section === 'minimal') return <StartAccount key={section} minimal={section === 'minimal'} />
  const Section = startSectionViews[section]
  return <div className={layout.shell} lang="en">
    <header className={layout.header}>
      <a href="./" className={layout.brand}>GoFurry UI Gallery</a>
      <nav aria-label="Products" className={layout.products}>
        <a href="./" data-status="active">Start</a>
        <a href={mainLink('/lab/ui/main', 'en')}>Main site</a>
      </nav>
    </header>
    <div className={styles.layout} data-start-gallery>
      <aside className={styles.sidebar}>
        <nav aria-label="Start components">
          {startSections.map(([id, label]) => <a key={id} href={'?section=' + id}
            onClick={event => {
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
              event.preventDefault()
              history.pushState(null, '', event.currentTarget.href)
              setSection(id)
              window.scrollTo(0, 0)
            }} aria-current={section === id ? 'page' : undefined}>{label}</a>)}
        </nav>
        <a href={import.meta.env.BASE_URL}>Open Start ↗</a>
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
  </div>
}
