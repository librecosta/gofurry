import { useEffect, useState } from 'react'
import { Button } from '../../main/ui/actions'
import { SearchField, Textarea, TextField } from '../../main/ui/fields'
import { ComboboxField, SelectField, type FieldOption } from '../../main/ui/picker-fields'
import { Popover } from '../../main/ui/overlays'
import { Specimen } from './main-specimen'
import styles from './main-inputs.module.scss'

const areas = [
  { value: 'sites', label: 'Community sites' },
  { value: 'games', label: 'Independent games' },
  { value: 'yearbooks', label: 'Yearbooks' },
  { value: 'scheduled', label: 'Scheduled collections', disabled: true },
]

const directoryOrder = [
  { value: 'heat_7d', label: 'Weekly heat' },
  { value: 'published_desc', label: 'Latest added' },
  { value: 'name_asc', label: 'Site name' },
]

const destinations = [...areas, { value: 'archive', label: 'An independently maintained archive of illustrated community field guides' }]

const cities = [
  { value: 'beijing', label: '北京 · Beijing' },
  { value: 'chengdu', label: '成都 · Chengdu' },
  { value: 'shanghai', label: '上海 · Shanghai' },
  { value: 'tokyo', label: '東京 · Tokyo' },
  { value: 'london', label: 'London' },
  { value: 'san-francisco', label: 'San Francisco' },
]

export function Inputs() {
  return <Specimen id="inputs" title="Inputs" description="Borderless fields on the canvas, soft panels and floating surfaces."
    sources={[
      ['Text controls', 'main/ui/fields.tsx'], ['Select and combobox', 'main/ui/picker-fields.tsx'],
      ['Field surface', 'styles/_field-surface.scss'], ['Native visuals', 'styles/_native-inputs.scss'],
    ]}
    usage={'<TextField label="Display name" name="name" />\n<SearchField label="Search" name="q" value={query} onValueChange={setQuery} />\n<Textarea label="Summary" rows={3} />\n<SelectField label="Section" name="section" options={sections} />\n<ComboboxField label="City" name="city" options={cities} />'}>
    <div className={styles.canvas}>
      <section className={styles.sample}>
        <h3>Canvas</h3>
        <div className={styles.sizes}>
          <TextField label="Compact" size="compact" placeholder="Short label" />
          <TextField label="Default" placeholder="Display name" autoComplete="nickname" description="Shown on your profile." />
          <TextField label="Large" size="large" defaultValue="GoFurry" />
        </div>
      </section>
      <SearchExamples />
      <div className={styles.columns}>
        <section className={styles.panel} data-field-surface="soft">
          <h3>Soft surface</h3>
          <TextField label="Contact email" type="email" defaultValue="editor@" error="Enter a complete email address." />
          <TextField label="Public slug" value="community-sites" readOnly description="Assigned by the directory." />
          <TextField label="Import source" value="Unavailable" disabled />
          <Textarea label="Summary" defaultValue="Discover games, communities and independent creations." rows={3} />
        </section>
        <section className={styles.panel} data-field-surface="soft">
          <h3>Pickers</h3>
          <SelectField label="Section" options={areas} placeholder="Choose a section" name="section" />
          <SelectField label="Directory order" options={directoryOrder} defaultValue="heat_7d" size="compact" />
          <SelectField label="Default directory" options={areas} defaultValue="sites" size="compact" readOnly />
          <CityExample />
          <FloatingExample />
        </section>
      </div>
    </div>
  </Specimen>
}

function SearchExamples() {
  const [compactQuery, setCompactQuery] = useState('')
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')

  return <section className={styles.sample}>
    <h3>Search fields</h3>
    <div className={styles.columns}>
      <SearchField label="Filter the directory" size="compact" placeholder="Find a category" value={compactQuery} onValueChange={setCompactQuery} />
      <form className={styles.searchForm} onSubmit={event => {
        event.preventDefault()
        setSubmitted(String(new FormData(event.currentTarget).get('q') ?? ''))
      }}>
        <SearchField label="Search GoFurry" name="q" size="large" placeholder="Search sites and games" value={query} onValueChange={setQuery} />
        <p role="status" className={styles.searchStatus}>{submitted && `Searched for “${submitted}”`}</p>
      </form>
    </div>
  </section>
}

function CityExample() {
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<{ query: string; options: readonly FieldOption[] }>({ query: '', options: cities })
  const loading = query !== '' && query !== result.query
  useEffect(() => {
    if (!query) return
    const timer = window.setTimeout(() => {
      setResult({ query, options: cities.filter(item => item.label.toLowerCase().includes(query)) })
    }, 420)
    return () => window.clearTimeout(timer)
  }, [query])

  const options = query ? result.options : cities
  return <ComboboxField label="City" name="city" placeholder="Try Chengdu or 成都" size="large" filter={null}
    options={loading ? [] : options} loading={loading} inputValue={text}
    emptyText="No cities found." loadingText="Looking up cities…"
    onInputValueChange={(value, event) => {
      setText(value)
      setQuery(event.reason === 'input-change' ? value.trim().toLowerCase() : '')
    }} />
}

function FloatingExample() {
  return <div>
    <Popover title="Floating surface" width={312} trigger={<Button variant="secondary" size="compact">Open floating field</Button>}>
      <div className={styles.floatingFields}>
        <TextField label="Collection title" placeholder="A new collection" />
        <SelectField label="Destination" options={destinations} placeholder="Choose a section" size="compact" />
      </div>
    </Popover>
  </div>
}
