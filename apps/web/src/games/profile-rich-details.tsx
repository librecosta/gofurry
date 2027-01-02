import { useRichLinkClick } from '../external-links'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Locale } from '../locale-path'
import { SegmentedControl } from '../main/ui/choices'
import { DescriptionList, Table } from '../main/ui/data-display'
import { SectionHeader } from '../main/ui/editorial'
import { SelectField } from '../main/ui/picker-fields'
import { Prose } from '../main/ui/reading'
import { canonicalSiteLanguage, siteLanguageName } from '../navigation/site-language'
import { text } from './messages'
import { profileCopy } from './profile-copy'
import { utcDate, type GameRequirements, type Profile } from './profile-data'
import { releaseDate } from './profile-sections'
import { IntroductionMedia } from './introduction-media'
import styles from './profile.module.scss'

export type PublicGameRichDetails = {
  locale: Locale; fallback: boolean
  markdown?: boolean
  detailed_description?: string; about_the_game?: string; short_description?: string
  required_age?: number; ratings?: Record<string, { rating?: string; required_age?: string }>
  content_descriptors?: { ids: number[] | null; notes?: string }
  controller_support?: string
}

export function RichHTML({ html, introduction }: { html: string; introduction?: Locale }) {
  const content = useMemo(() => ({ __html: html }), [html])
  const body = useRef<HTMLDivElement>(null)
  const onClick = useRichLinkClick()
  useEffect(() => {
    body.current?.querySelectorAll<HTMLImageElement>('img[loading="lazy"]:not([width][height])').forEach(image => {
      if (image.complete && image.currentSrc) image.dataset.loaded = ''
    })
  }, [html])
  // Images without source dimensions need a layout box before the browser can
  // tell which lazy images are near the viewport.
  return <>
    <div ref={body} onClick={onClick} className={styles.richBody} data-introduction={introduction || undefined} onLoadCapture={event => {
      if (event.target instanceof HTMLImageElement) event.target.dataset.loaded = ''
    }} onErrorCapture={event => {
      if (event.target instanceof HTMLImageElement) event.target.dataset.loaded = ''
    }} dangerouslySetInnerHTML={content} />
    {introduction && <IntroductionMedia key={html} body={body} locale={introduction} />}
  </>
}

export function ProfileIntroduction({ value, locale }: { value?: PublicGameRichDetails; locale: Locale }) {
  const body = value?.about_the_game || value?.detailed_description
  if (!body || !value) return null
  // The sanitizer emits plain h4 tags. Only the introduction sits directly below an h2.
  const introduction = body.replaceAll('<h4>', '<h3>').replaceAll('</h4>', '</h3>')
  return <section>
    <SectionHeader title={locale === 'zh' ? '关于游戏' : 'About the game'} variant="compact" />
    <Prose width="available" lang={value.locale}><RichHTML html={introduction} introduction={locale} /></Prose>
  </section>
}

export function GameInformation({ profile, locale }: { profile: Profile; locale: Locale }) {
  const zh = locale === 'zh'
  const m = profileCopy[locale]
  const rich = profile.published_details
  const sources = profile.sources.filter(source => source.active && source.details?.type !== 'demo')
  const published = (key: 'developers' | 'publishers') => sources.find(source => source.details?.[key]?.length)?.details?.[key]?.join(' · ')
  const firstPlayable = profile.release?.first_observed_available_on ?? profile.steam_facts?.first_available?.window_start
  const listed = profile.first_published_at
  const controller = rich?.controller_support === 'full' ? (zh ? '完整支持' : 'Full support')
    : rich?.controller_support === 'partial' ? (zh ? '部分支持' : 'Partial support') : undefined
  const ratings = Object.entries(rich?.ratings ?? {}).flatMap(([board, value]) =>
    value.rating ? [board.toUpperCase() + ' ' + value.rating] : [])
  const details: { label: string; value: ReactNode }[] = []
  const add = (label: string, value: ReactNode) => { if (value != null && value !== '') details.push({ label, value }) }
  add(m.developers, published('developers'))
  add(m.publishers, published('publishers'))
  add(profile.release_state === 'upcoming' ? (zh ? '计划发行' : 'Planned release') : (zh ? '发行日期' : 'Release date'),
    profile.release_state === 'unknown' ? undefined : releaseDate(profile, locale))
  add(zh ? '首次观测可玩' : 'First seen playable', firstPlayable && <time dateTime={firstPlayable}>{utcDate(firstPlayable, locale)}</time>)
  add(zh ? '运行平台' : 'Platforms', profile.runtime_platforms?.map(system => text[locale][system]).join(' · '))
  add(zh ? '控制器支持' : 'Controller support', controller)
  add(zh ? '收录日期' : 'Added to GoFurry', listed && <time dateTime={listed}>{utcDate(listed, locale)}</time>)
  add(zh ? '年龄分级' : 'Age ratings', ratings.join(' · '))
  add(zh ? '最低年龄' : 'Minimum age', rich?.required_age ? rich.required_age + '+' : undefined)
  const steamLanguages = profile.steam_facts?.languages ?? []
  const coveredLanguages = new Set(steamLanguages.flatMap(item => {
    const code = item.code && canonicalSiteLanguage(item.code)
    return code ? [code] : []
  }))
  const languages = (profile.supported_languages ?? []).filter(code => !coveredLanguages.has(canonicalSiteLanguage(code) ?? code))
  const steamTitle = (zh ? 'Steam 语言详情' : 'Steam language details') + ' (' + steamLanguages.length + ')'
  const caption = steamTitle + (profile.steam_facts_app_id ? ' · Steam App ' + profile.steam_facts_app_id : '')
  const support = (value?: boolean) => {
    const label = value === undefined ? (zh ? '未知' : 'Unknown') : value ? (zh ? '支持' : 'Supported') : (zh ? '不支持' : 'Not supported')
    return <span role="img" aria-label={label} title={label} data-supported={value}>{value === undefined ? '?' : value ? '✓' : '—'}</span>
  }
  return <>
    {(details.length > 0 || rich?.content_descriptors?.notes) && <section>
      <SectionHeader title={zh ? '基本资料' : 'Basic information'} variant="compact" />
      {details.length > 0 && <DescriptionList layout="compact-labels" size="compact" items={details} />}
      {rich?.content_descriptors?.notes && <Prose width="available"><RichHTML html={rich.content_descriptors.notes} /></Prose>}
    </section>}
    {(languages.length > 0 || steamLanguages.length > 0) && <section>
      <div className={styles.railHeading}>
        <SectionHeader title={zh ? '支持语言' : 'Supported languages'} variant="compact" />
        {steamLanguages.length > 0 && <span aria-hidden="true">{caption}</span>}
      </div>
      {steamLanguages.length > 0 && <Table size="compact" caption={caption} hideCaption minInlineSize="17rem">
        <thead><tr><th scope="col">{zh ? '语言' : 'Language'}</th><th scope="col">{zh ? '界面' : 'Interface'}</th>
          <th scope="col">{zh ? '字幕' : 'Subtitles'}</th><th scope="col">{zh ? '完整音频' : 'Full audio'}</th></tr></thead>
        <tbody>{steamLanguages.map(item => <tr key={item.sort_order}><th scope="row">{item.code && canonicalSiteLanguage(item.code) ? siteLanguageName(item.code, locale) : item.steam_name}</th>
          <td>{support(item.interface)}</td><td>{support(item.subtitles)}</td><td>{support(item.full_audio)}</td></tr>)}</tbody>
      </Table>}
      {languages.length > 0 && <>
        {steamLanguages.length > 0 && <p className={styles.muted}>{zh ? '其他收录语言（编辑资料）' : 'Additional languages in the editorial record'}</p>}
        <ul className={styles.languageTags}>{languages.map(code => <li key={code}>{siteLanguageName(code, locale)}</li>)}</ul>
      </>}
    </section>}
    {!!profile.system_requirements?.length && <SystemRequirements sources={profile.system_requirements} locale={locale} />}
    {!details.length && !rich?.content_descriptors?.notes && !languages.length && !steamLanguages.length && !profile.system_requirements?.length &&
      <p className={styles.muted}>{zh ? '暂无公开游戏资料。' : 'No published game information yet.'}</p>}
  </>
}

const requirementPlatforms = [
  { value: 'windows', label: 'Windows' }, { value: 'macos', label: 'macOS' }, { value: 'linux', label: 'Linux' },
] as const

export function SystemRequirements({ sources, locale }: { sources: GameRequirements[]; locale: Locale }) {
  const zh = locale === 'zh'
  const [selected, setSelected] = useState(String(sources[0]?.app_id))
  const source = sources.find(item => String(item.app_id) === selected) ?? sources[0]
  if (!source) return null
  return <SourceRequirements key={source.app_id} source={source} locale={locale}>
    {sources.length > 1 && <SelectField label={zh ? '配置来源' : 'Requirements source'} size="compact" hideLabel
      options={sources.map(item => ({ value: String(item.app_id), label: 'Steam App ' + item.app_id }))}
      value={selected} onValueChange={value => { if (value) setSelected(value) }} />}
  </SourceRequirements>
}

function SourceRequirements({ source, locale, children }: { source: GameRequirements; locale: Locale; children: ReactNode }) {
  const zh = locale === 'zh'
  const choices = requirementPlatforms.filter(item => source[item.value])
  const [platform, setPlatform] = useState<(typeof requirementPlatforms)[number]['value']>(choices[0]?.value ?? 'windows')
  const selected = source[platform]
  if (!selected) return null
  return <section>
    <div className={styles.railHeading}>
      <SectionHeader title={zh ? '系统需求' : 'System requirements'} variant="compact" />
      {children}
      {choices.length > 1 && <SegmentedControl label={zh ? '配置平台' : 'Requirements platform'} choices={choices} value={platform} onChange={setPlatform} />}
    </div>
    <div className={styles.requirements} lang={source.locale === 'zh-cn' ? 'zh' : source.locale}>
      {selected.minimum && <Requirement html={selected.minimum} locale={locale} kind="minimum" />}
      {selected.recommended && <Requirement html={selected.recommended} locale={locale} kind="recommended" />}
    </div>
  </section>
}

function Requirement({ html, locale, kind }: { html: string; locale: Locale; kind: 'minimum' | 'recommended' }) {
  const minimum = kind === 'minimum'
  const title = minimum ? (locale === 'zh' ? '最低配置' : 'Minimum') : (locale === 'zh' ? '推荐配置' : 'Recommended')
  const leadingHeading = /^\s*(?:<p>\s*)?<(b|strong|h[2-6])>\s*([^<]+?)\s*[：:]?\s*<\/\1>/i.exec(html)?.[2]?.trim()
  const sourceHasTitle = minimum ? /^(?:minimum|最低配置)$/i.test(leadingHeading ?? '') : /^(?:recommended|推荐配置)$/i.test(leadingHeading ?? '')
  return <section aria-label={title}>
    {!sourceHasTitle && <h3>{title}</h3>}
    <Prose width="available"><RichHTML html={html} /></Prose>
  </section>
}
