import { useLayoutEffect, useState } from 'react'
import { QuickAccessProvider, useQuickAccess } from '../quick-access-data'
import { initialData, type QuickData } from '../quick-model'
import { useStartPreferences } from '../preferences'
import { WidgetProvider } from '../widget-state'
import { WallpaperProvider } from '../wallpaper-state'
import { WidgetBar } from '../widget-bar'
import { StartSettings } from '../settings-entry'
import { Workspace } from '../workspace'
import { StartButton } from '../ui/controls'
import { StartSegmentedControl } from '../ui/choice'
import { links as ai } from '../tools/ai-hub'
import { links as assets } from '../tools/asset-hub'
import { links as games } from '../tools/game-data-hub'
import styles from './start.module.scss'

const examples = [{ name: { en: 'GoFurry' }, href: 'https://gofurry.com/', icon: import.meta.env.BASE_URL + 'gofurry-favicon.png' }, ...ai, ...assets, ...games]
const icons = Object.fromEntries(examples.map(link => [new URL(link.href).hostname, link.icon]))
const sites = examples.map(({ name, href }, i) => ({ id: 'sample-' + i, name: name.en, url: href }))

function sample(preset: string): QuickData {
  if (preset !== 'Mixed') return initialData(sites.slice(0, Number(preset)))
  const folders = [
    { id: 'ai', name: 'AI', siteIds: sites.slice(1, 6).map(s => s.id) },
    { id: 'art', name: 'Design', siteIds: sites.slice(11, 15).map(s => s.id) },
    { id: 'games', name: 'Games', siteIds: sites.slice(19, 23).map(s => s.id) },
  ]
  const members = new Set(folders.flatMap(f => f.siteIds))
  const mixed = sites.filter((_, index) => ![7, 9, 15, 16].includes(index))
  const root = mixed.filter(s => !members.has(s.id)).map(s => s.id)
  return {
    version: 4, sites: mixed, folders,
    launcherOrder: [root[0], 'ai', ...root.slice(1, 4), 'art', ...root.slice(4, 6), 'games', ...root.slice(6)],
    desktopIds: ['ai', 'sample-1', 'games', 'sample-0', 'art'],
  }
}

export function LauncherSample({ materials = false }: { materials?: boolean }) {
  const [preset, set] = useState('Mixed')
  const { setQuickAccess } = useStartPreferences()
  useLayoutEffect(() => setQuickAccess(true), [])
  return <div className={styles.widgetDemo}>
    {!materials && <StartSegmentedControl label="Sample sites" value={preset} onChange={set}
      choices={['0', '4', '12', '24', 'Mixed'].map(value => ({ value, label: value }))} />}
    <WallpaperProvider preview><WidgetProvider preview>
      <QuickAccessProvider key={preset} previewData={sample(preset)} previewIcons={icons}>
        <Preview materials={materials} />
      </QuickAccessProvider>
    </WidgetProvider></WallpaperProvider>
  </div>
}

function Preview({ materials }: { materials: boolean }) {
  const { data, openLauncher } = useQuickAccess()
  const [open, setOpen] = useState(false)
  return <>
    {!materials && <div className={styles.inline}>
      {[
        { label: 'Open launcher', editing: false }, { label: 'Edit launcher', editing: true },
        ...(data.folders.length ? [
          { label: 'Open folder', editing: false, folder: data.folders[0].id },
          { label: 'Edit folder', editing: true, folder: data.folders[0].id },
        ] : []),
      ].map(({ label, ...options }) =>
        <StartButton key={label} className={styles.action} onClick={event => openLauncher({
          source: 'gallery', trigger: event.currentTarget, ...options,
        })}>{label}</StartButton>)}
    </div>}
    <div className={styles.searchScene}>
      <StartSettings open={open} setOpen={setOpen} />
      <Workspace />
      <WidgetBar />
    </div>
  </>
}
