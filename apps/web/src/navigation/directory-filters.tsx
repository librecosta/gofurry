import { useState } from 'react'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/ssr/SlidersHorizontal'
import { Button } from '../main/ui/actions'
import { Checkbox, FilterChip } from '../main/ui/choices'
import { Dialog, DialogClose } from '../main/ui/dialogs'
import { SelectField } from '../main/ui/picker-fields'
import { TextField } from '../main/ui/fields'
import type { Locale } from '../locale-path'
import { categoryCodes, operatingFilters, type OperatingFilter } from './contracts'
import { tagCodes, type Criteria, type Term } from './data'
import { categories, copy } from './messages'
import { operatingCopy } from './site-operating'
import { canonicalSiteLanguage, commonSiteLanguages, siteLanguageLimit, siteLanguageName } from './site-language'
import { tagPalettes } from './palettes'
import styles from './directory.module.scss'

export type FilterDimension = 'category' | 'tags' | 'languages'
type Filters = Pick<Criteria, FilterDimension | 'operating_status'>

export function toggleFilter<F extends Filters>(filters: F, dimension: FilterDimension, code: string): F {
  const selected = filters[dimension]
  if (dimension === 'languages' && selected.length >= siteLanguageLimit && !selected.includes(code)) return filters
  return { ...filters, [dimension]: selected.includes(code) ? selected.filter(value => value !== code) : [...selected, code] }
}

const hasFilters = (filters: Filters) => filters.category.length || filters.tags.length || filters.languages.length || filters.operating_status

type FilterProps = { filters: Filters; tags: Term[]; locale: Locale }

export function DirectoryFilters({ filters, tags, locale, onToggle, onOperating, onReset }: FilterProps & {
  onToggle: (dimension: FilterDimension, code: string) => void
  onOperating: (status?: OperatingFilter) => void
  onReset?: () => void
}) {
  const m = copy[locale]
  return <div className={styles.filterGroups}>
    <div className={styles.categoryFilters}>
      {onReset && <Button type="button" variant="ghost" size="compact" className={styles.resetFilter}
        disabled={!hasFilters(filters)} onClick={onReset}>{m.reset}</Button>}
      <fieldset className={styles.filterGroup}>
        <legend>{m.categories}</legend>
        <div className={styles.categories}>
          {categoryCodes.map(code => <Checkbox key={code} label={categories[code][locale]}
            checked={filters.category.includes(code)}
            onCheckedChange={() => onToggle('category', code)} />)}
        </div>
      </fieldset>
    </div>
    <SelectField label={operatingCopy[locale].label} value={filters.operating_status ?? 'available'}
      options={operatingFilters.map(value => ({ value, label: operatingCopy[locale][value] }))}
      onValueChange={value => onOperating(operatingFilters.find(status => status !== 'available' && status === value))} />
    <fieldset className={styles.filterGroup}>
      <legend>{m.tags}</legend>
      <div className={styles.tags}>
        {tagCodes.map(code => <FilterChip key={code} label={tags.find(tag => tag.code === code)?.[locale] ?? code}
          palette={tagPalettes[code]}
          selected={filters.tags.includes(code)} onSelect={() => onToggle('tags', code)} />)}
      </div>
    </fieldset>
    <LanguageFilters values={filters.languages} locale={locale} toggle={code => onToggle('languages', code)} />
  </div>
}

export function LanguageFilters({ values, locale, toggle }: { values: string[]; locale: Locale; toggle: (code: string) => void }) {
  const [input, setInput] = useState('')
  const zh = locale === 'zh'
  const code = canonicalSiteLanguage(input)
  const choices = [...new Set([...commonSiteLanguages, ...values])]
  return <fieldset className={styles.filterGroup}>
    <legend>{zh ? '支持语言' : 'Supported languages'}</legend>
    <div className={styles.tags}>
      {choices.map(code => <FilterChip key={code} label={siteLanguageName(code, locale)}
        selected={values.includes(code)} onSelect={() => toggle(code)} />)}
    </div>
    <div className={styles.languageInput}>
      <TextField label={zh ? '其它语言代码' : 'Other language code'} placeholder="e.g. it, vi" size="compact"
        value={input} maxLength={63} onChange={event => setInput(event.target.value)} />
      <Button type="button" size="compact" variant="secondary" disabled={!code || values.includes(code) || values.length >= siteLanguageLimit}
        onClick={() => { if (code) { toggle(code); setInput('') } }}>{zh ? '添加' : 'Add'}</Button>
    </div>
  </fieldset>
}

export function DirectoryFilterDialog({ filters, tags, locale, onApply }: FilterProps & { onApply: (filters: Filters) => void }) {
  const m = copy[locale]
  const [draft, setDraft] = useState(filters)
  const active = filters.category.length + filters.tags.length + filters.languages.length + Number(Boolean(filters.operating_status))
  return <Dialog title={m.filters} description={m.filterHint} closeLabel={m.close} placement="bottom" size="wide"
    trigger={<Button variant="secondary" size="compact" onClick={() => setDraft(filters)}>
      <SlidersHorizontalIcon size={16} aria-hidden />{m.filters}{active ? ' (' + active + ')' : ''}
    </Button>}
    footer={<>
      <Button type="button" variant="ghost" size="compact" className={styles.dialogReset}
        disabled={!hasFilters(draft)} onClick={() => setDraft({ category: [], tags: [], languages: [] })}>{m.reset}</Button>
      <DialogClose render={<Button variant="secondary" size="compact" />}>{m.cancel}</DialogClose>
      <DialogClose render={<Button size="compact" onClick={() => onApply(draft)} />}>{m.apply}</DialogClose>
    </>}>
    <DirectoryFilters filters={draft} tags={tags} locale={locale}
      onOperating={operating_status => setDraft(value => ({ ...value, operating_status }))}
      onToggle={(dimension, code) => setDraft(value => toggleFilter(value, dimension, code))} />
  </Dialog>
}
