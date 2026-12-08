import { useState } from 'react'
import { Checkbox, FilterChip, Radio, RadioGroup, SegmentedControl, Slider, Switch } from '../../main/ui/choices'
import { Specimen } from './main-specimen'
import { genrePalette } from '../../games/genre-palette'
import styles from './main-navigation-samples.module.scss'

const platforms = ['Windows', 'Linux'] as const
const releaseFilters = [
  { value: 'all', label: 'All' }, { value: 'released', label: 'Released' }, { value: 'upcoming', label: 'Upcoming' },
] as const
const densities = [
  { value: 'list', label: 'List' }, { value: 'grid', label: 'Grid' }, { value: 'map', label: 'Map', disabled: true },
] as const
const filterExamples: { label: string; genre?: string }[] = [
  { label: 'Adventure', genre: 'adventure' }, { label: 'RPG', genre: 'rpg' },
  { label: 'Visual novel', genre: 'visual-novel' }, { label: 'Cozy' },
]

export function Choices() {
  const [enabled, setEnabled] = useState<readonly string[]>(['Windows'])
  const [release, setRelease] = useState<'all' | 'released' | 'upcoming'>('released')
  const [view, setView] = useState<'list' | 'grid' | 'map'>('list')

  return <Specimen id="choices" title="Choices" description="Choose platforms, switch preferences and adjust values with the keyboard or pointer."
    sources={ [['Component source', 'main/ui/choices.tsx'], ['Styles', 'main/ui/choices.module.scss']] }
    usage={'<Checkbox label="Windows" defaultChecked />\n<RadioGroup aria-label="Release status" defaultValue="all">\n  <Radio label="All games" value="all" />\n  <Radio label="Released" value="released" />\n</RadioGroup>\n<Switch label="Show updates" defaultChecked />\n<Slider label="Preview volume" defaultValue={40} />\n<SegmentedControl label="View" choices={views} value={view} onChange={setView} />\n<FilterChip label="Adventure" selected={selected} onSelect={toggle} />'}>
    <div className={styles.grid}>
      <section className={styles.card}>
        <h3>Checkbox</h3>
        <Checkbox label="All platforms" checked={enabled.length === platforms.length} indeterminate={enabled.length === 1}
          onCheckedChange={checked => setEnabled(checked ? platforms : [])} />
        {platforms.map(platform => <Checkbox key={platform} label={platform} checked={enabled.includes(platform)}
          onCheckedChange={checked => setEnabled(current => checked ? [...current, platform] : current.filter(item => item !== platform))} />)}
        <Checkbox label="Unavailable platform" disabled />
      </section>
      <section className={styles.card}>
        <h3>Radio group</h3>
        <RadioGroup aria-label="Release status" defaultValue="all">
          <Radio label="All games" value="all" />
          <Radio label="Released" value="released" />
          <Radio label="Upcoming" value="upcoming" />
          <Radio label="Archived" value="archived" disabled />
        </RadioGroup>
      </section>
      <section className={styles.card}>
        <h3>Switch</h3>
        <Switch label="Show notifications" defaultChecked />
        <Switch label="Autoplay videos" />
        <Switch label="Background updates" disabled />
      </section>
      <section className={styles.card}>
        <h3>Slider</h3>
        <Slider label="Preview volume" defaultValue={0.4} min={0} max={1} step={0.01} format={{ style: 'percent' }} />
        <Slider label="Volume limit" defaultValue={40} disabled showValue={false} />
      </section>
      <section className={styles.card}>
        <h3>Segmented control</h3>
        <p>Compact · 32px</p>
        <SegmentedControl label="Browse releases" choices={releaseFilters} value={release} onChange={setRelease} />
        <p>Default · 40px</p>
        <SegmentedControl label="Results view" choices={densities} value={view} onChange={setView} size="default" />
      </section>
      <Chips />
    </div>
  </Specimen>
}

function Chips() {
  const [category, setCategory] = useState('All games')
  const [genres, setGenres] = useState(['Adventure', 'Visual novel'])
  const [platform, setPlatform] = useState(true)

  return <section className={styles.card}>
    <h3>Filter chips</h3>
    <p id="single-filter">Single selection · 28px</p>
    <div className={styles.row} role="group" aria-labelledby="single-filter">
      {['All games', 'Free to play'].map(item => <FilterChip key={item} label={item} selected={category === item} onSelect={() => setCategory(item)} />)}
    </div>
    <p id="genre-filter">Multiple selection · 32px</p>
    <div className={styles.row} role="group" aria-labelledby="genre-filter">
      {filterExamples.map(({ label, genre }) => <FilterChip key={label} label={label} size="default"
        palette={genre ? genrePalette(genre) : undefined} selected={genres.includes(label)}
        onSelect={() => setGenres(current => current.includes(label) ? current.filter(item => item !== label) : [...current, label])} />)}
      {platform ? <FilterChip label="Linux" removeLabel="Remove Linux filter" onRemove={() => setPlatform(false)} size="default" />
        : <FilterChip label="Linux" selected={false} onSelect={() => setPlatform(true)} size="default" />}
    </div>
  </section>
}
