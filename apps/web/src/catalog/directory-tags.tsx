import { Children, useState, type ReactNode } from 'react'
import type { Locale } from '../locale-path'
import { usePreferences } from '../preferences'
import { Button } from '../main/ui/actions'
import { FilterChip, SegmentedControl } from '../main/ui/choices'
import styles from './directory-tags.module.scss'

export const roles = ['tags', 'tags_all', 'tags_exclude'] as const
type Role = typeof roles[number]
type Tags = Record<Role, string[]>
const names = {
  zh: { tags: '任一', tags_all: '必选', tags_exclude: '排除' },
  en: { tags: 'Any', tags_all: 'All', tags_exclude: 'Exclude' },
}
const markers = { tags: 'any', tags_all: 'all', tags_exclude: 'exclude' } as const

export function roleOf(tags: Tags, code: string) {
  return roles.find(key => tags[key]?.includes(code))
}

export function moveTag(tags: Tags, role: Role, code: string): Tags {
  function next(key: Role) {
    const values = tags[key] ?? []
    return role === key && !values.includes(code) ? [...values, code].sort() : values.filter(v => v !== code)
  }
  return { tags: next('tags'), tags_all: next('tags_all'), tags_exclude: next('tags_exclude') }
}

export function tagLabel(locale: Locale, role: Role, name: string, group?: string) {
  return [group, names[locale][role], name].filter(Boolean).join(' · ')
}

export function RatingFilter({ locale, value, onChange }: { locale: Locale; value?: string; onChange: (value?: string) => void }) {
  const { contentPreference } = usePreferences()
  if (contentPreference !== 'NSFW') return null
  const label = locale === 'zh' ? '内容分级' : 'Content rating'
  return <div className={styles.rating}>{label}
    <SegmentedControl label={label} choices={[{ value: 'all', label: locale === 'zh' ? '全部' : 'All' },
      { value: 'sfw', label: 'SFW' }, { value: 'nsfw', label: 'NSFW' }]}
      value={value ?? 'all'} onChange={v => onChange(v === 'all' ? undefined : v)} />
  </div>
}

export function TagFilters({ groups, locale, value, onChange, disclosure }: {
  groups: { code: string; name: string; terms: { code: string; name: string }[] }[]
  locale: Locale; value: Tags; onChange: (tags: Tags) => void
  disclosure?: (group: { title: string; count: number; initialOpen: boolean; children: ReactNode }) => ReactNode
}) {
  const [mode, setMode] = useState<Role>('tags')
  const zh = locale === 'zh'
  const genre = groups.find(g => g.code === 'genre')?.terms ?? []
  const required = genre.filter(t => value.tags_all.includes(t.code)).length
  const atLimit = !!disclosure && roles.reduce((total, role) => total + value[role].length, 0) >= 92
  const impossible = required + Number(genre.some(t => value.tags.includes(t.code))) > 2
  return <div className={styles.area}>
    <div className={styles.bar}>
      <SegmentedControl label={zh ? '标签选择方式' : 'Tag selection'} value={mode} onChange={setMode}
        choices={roles.map(value => ({ value, label: names[locale][value] }))} />
      <span>{mode === 'tags' ? disclosure
        ? zh ? '同一分类内匹配任一项，不同分类需同时满足。' : 'Match any per group and every selected group.'
        : zh ? '匹配任一所选标签。' : 'Match any of these tags.'
        : mode === 'tags_all' ? zh ? '必须包含所有必选标签。' : 'Require every marked tag.'
        : zh ? '排除含任一排除标签的结果。' : 'Hide results with any excluded tag.'}</span>
      {atLimit && <span role="status">{zh ? '最多选择 92 个标签。' : 'Select up to 92 tags.'}</span>}
      {impossible && <span role="status">{zh ? '游戏最多有两个核心类型，请减少必选条件。' : 'Games have at most two genres. Require fewer.'}</span>}
    </div>
    {groups.map(group => {
      const children = <div className={styles.tags}>{group.terms.map(term => {
        const role = roleOf(value, term.code)
        return <FilterChip key={term.code} label={term.name} match={role ? markers[role] : 'none'}
          disabled={atLimit && !role} selected={!!role} description={role ? names[locale][role] : undefined}
          onSelect={() => onChange(moveTag(value, mode, term.code))} />
      })}</div>
      return <div key={group.code}>{disclosure ? disclosure({ title: group.name, children,
        count: group.terms.filter(term => roleOf(value, term.code)).length,
        initialOpen: ['genre', 'character', 'play-mode'].includes(group.code) }) : children}</div>
    })}
  </div>
}

export function DraftSummary({ labels, locale }: { labels: string[]; locale: Locale }) {
  if (!labels.length) return null
  return <details className={styles.summary}><summary>{locale === 'zh' ? '已选条件' : 'Selected filters'} ({labels.length})</summary>
    {labels.join(' / ')}
  </details>
}

export function SelectedConditions({ locale, children }: { locale: Locale; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false)
  const chips = Children.toArray(children)
  if (chips.length <= 6) return children
  return <>
    {expanded ? children : chips.slice(0, 5)}
    <Button variant="ghost" size="compact" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? locale === 'zh' ? '收起' : 'Less' : '+' + (chips.length - 5) + (locale === 'zh' ? ' 更多' : ' more')}
    </Button>
  </>
}
