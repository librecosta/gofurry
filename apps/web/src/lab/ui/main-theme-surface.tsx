import { useRef, useState } from 'react'
import { getRouteApi, Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { DesktopIcon } from '@phosphor-icons/react/dist/ssr/Desktop'
import { ColumnsIcon } from '@phosphor-icons/react/dist/ssr/Columns'
import { DeviceMobileIcon } from '@phosphor-icons/react/dist/ssr/DeviceMobile'
import { ListBulletsIcon } from '@phosphor-icons/react/dist/ssr/ListBullets'
import { Avatar } from '../../account/avatar'
import { useSystemTheme } from '../../appearance'
import { ExternalLinks } from '../../external-links'
import { GameCard } from '../../games/game-card'
import type { Locale } from '../../locale-path'
import { ChannelNavigation } from '../../main/channel-navigation'
import { GlobalHeader, type MainContentPreference } from '../../main/global-header'
import { Button, IconButton } from '../../main/ui/actions'
import { Checkbox, SegmentedControl, Switch } from '../../main/ui/choices'
import { Metric } from '../../main/ui/data-display'
import { SectionHeader } from '../../main/ui/editorial'
import { ExternalLinkDialog } from '../../main/ui/external-link-dialog'
import { SearchField, TextField } from '../../main/ui/fields'
import { DropdownMenu, MenuItem } from '../../main/ui/overlays'
import { PageContainer } from '../../main/ui/page-container'
import { localization } from '../../navigation/cards'
import type { CategoryCode } from '../../navigation/data'
import { DirectoryCard } from '../../navigation/directory-card'
import { categories, copy } from '../../navigation/messages'
import { sample } from './account-samples'
import { galleryGame } from './main-games'
import { ReadingArticle } from './main-reading'
import { sites, tags } from './surface-samples'
import styles from './main-theme-surface.module.scss'

const route = getRouteApi('/lab/ui/main')
const schemes = [
  { value: 'current', label: 'Current' },
  ...([['a', 'White'], ['b', 'Gray'], ['c', 'Contextual'], ['d', 'Subtle']] as const).map(([value, name]) => ({
    value, label: <span title={name + ' Canvas'}>{value.toUpperCase()}<span className={styles.name}> {name}</span></span>,
  })),
] as const
const modes = [{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }] as const
const edges = [{ value: 'fill', label: 'Fill' }, { value: 'line', label: 'Outline' }, { value: 'shadow', label: 'Shadow' }] as const
const widths = [
  { value: 'wide', label: <span title="Full width"><DesktopIcon size={17} aria-label="Full width" /></span> },
  { value: 'split', label: <span title="Split screen · 960 px"><ColumnsIcon size={17} aria-label="Split screen" /></span> },
  { value: 'phone', label: <span title="Phone · 390 px"><DeviceMobileIcon size={17} aria-label="Phone" /></span> },
] as const
const scenes = [
  ['discovery', '精选与排行', 'Discovery'], ['directory', '网站目录', 'Directory'],
  ['settings', '数据与设置', 'Data & settings'], ['reading', '文章阅读', 'Reading'],
] as const

export function ThemeSurface() {
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const { scheme = 'current', mode = 'light', edge = 'fill', width = 'wide', lang = 'zh' } = search
  const theme = useSystemTheme(mode)
  const [content, setContent] = useState<MainContentPreference>('SFW')
  const toolbar = useRef<HTMLElement>(null)
  const update = (patch: Partial<typeof search>) => void navigate({
    search: previous => ({ ...previous, ...patch }), replace: true, resetScroll: false,
  })
  function jump(id: string) {
    const target = document.getElementById(id)
    if (target && toolbar.current) window.scrollBy(0, target.getBoundingClientRect().top - toolbar.current.offsetHeight)
  }

  return <main className={styles.lab} data-gallery-section="theme-surface" data-main-preview-theme={theme}>
    <header className={styles.toolbar} ref={toolbar}>
      <PageContainer className={styles.tools}>
        <div className={styles.title}>
          <Link to="/lab/ui/main" search={{}} aria-label="Back to Gallery"><ArrowLeftIcon size={16} /></Link>
          <h1>Theme &amp; Surface</h1>
        </div>
        <SegmentedControl label="Canvas" choices={schemes} value={scheme}
          onChange={scheme => update({ scheme: scheme === 'current' ? undefined : scheme })} />
        <SegmentedControl label="Appearance" choices={modes} value={theme}
          onChange={mode => update({ mode: mode === 'light' ? undefined : mode })} />
        <SegmentedControl label="Boundary" choices={edges} value={edge} disabled={scheme === 'current'}
          onChange={edge => update({ edge: edge === 'fill' ? undefined : edge })} />
        <SegmentedControl label="Preview width" choices={widths} value={width}
          onChange={width => update({ width: width === 'wide' ? undefined : width })} />
        <DropdownMenu trigger={<IconButton aria-label="Jump to scene" title="Jump to scene"><ListBulletsIcon /></IconButton>}>
          {scenes.map(([id, zh, en]) => <MenuItem key={id} onClick={() => jump(id)}>{lang === 'zh' ? zh : en}</MenuItem>)}
        </DropdownMenu>
      </PageContainer>
    </header>

    <div className={styles.preview} lang={lang} data-width={width} data-scheme={scheme} data-edge={edge}>
      <ExternalLinks locale={lang} dialog={ExternalLinkDialog} preview>
        <div id="discovery" className={styles.canvas}>
          <div className={styles.masthead}>
            <GlobalHeader channel="games" locale={lang} appearance={mode} contentPreference={content}
              onLocaleChange={lang => update({ lang: lang === 'zh' ? undefined : lang })}
              onAppearanceChange={mode => update({ mode: mode === 'light' ? undefined : mode })}
              onContentPreferenceChange={setContent} />
            <ChannelNavigation pathname="/games" locale={lang} />
          </div>
          <Discovery locale={lang} />
        </div>
        <div className={styles.canvas} data-context="structured">
          <Directory locale={lang} />
          <Settings locale={lang} />
        </div>
        <div id="reading" className={styles.canvas}>
          <PageContainer className={styles.reading}>
            <ReadingArticle language={lang} />
          </PageContainer>
        </div>
      </ExternalLinks>
    </div>
  </main>
}

function Discovery({ locale }: { locale: Locale }) {
  const games = [0, 6, 2].map(index => galleryGame(index, locale))
  const offer = games[2].price_summary
  if (offer?.amounts) offer.amounts = { ...offer.amounts, final: 999, discount_percent: 50 }
  games[1].platforms.push({ platform_code: 'gog', external_key: 'gallery' })
  return <PageContainer className={styles.discovery}>
    <section>
      <SectionHeader title={locale === 'zh' ? '精选游戏' : 'Featured games'} />
      <div className={styles.games}>
        {games.map(game => <GameCard key={game.public_id} game={game} locale={locale} shape="horizontal" />)}
      </div>
    </section>
    <aside className={styles.panel}>
      <SectionHeader title={copy[locale].trending} variant="compact" />
      <div className={styles.ranking}>
        {[[7, 986], [3, 857], [11, 794], [8, 623], [1, 572]].map(([index, heat_score], position) => <GameCard key={index} locale={locale}
          game={{ ...galleryGame(index, locale), heat_score }}
          shape="row" presentation="trending" rank={position + 1} />)}
      </div>
    </aside>
  </PageContainer>
}

const options = [...new Set(sites.map(site => site.primary_category).filter(category => category !== null))]
function Directory({ locale }: { locale: Locale }) {
  const [active, setActive] = useState<CategoryCode[]>([])
  const [query, setQuery] = useState('')
  const m = copy[locale]
  const results = sites.filter(site => {
    const { name, summary } = localization(site, locale)
    return (!active.length || site.primary_category && active.includes(site.primary_category))
      && (name + ' ' + summary).toLowerCase().includes(query.trim().toLowerCase())
  })
  return <PageContainer id="directory" className={styles.directory}>
    <SectionHeader title={m.directory} />
    <div className={styles.catalog}>
      <aside className={styles.panel}>
        <SearchField size="compact" label={m.search} hideLabel placeholder={m.search} value={query}
          onValueChange={setQuery} clearLabel={m.clearSearch} />
        <div className={styles.filterTitle}>
          <strong>{m.categories}</strong>
          <Button variant="ghost" size="compact" disabled={!active.length && !query}
            onClick={() => { setQuery(''); setActive([]) }}>{locale === 'zh' ? '重置' : 'Reset'}</Button>
        </div>
        <div className={styles.filters}>
          {options.map(code => <Checkbox key={code} label={categories[code][locale]} checked={active.includes(code)}
            onCheckedChange={checked => setActive(checked ? [...active, code] : active.filter(item => item !== code))} />)}
        </div>
      </aside>
      <div className={styles.sites}>
        {results.map(site => <DirectoryCard key={site.public_id} site={site} sort="name_asc"
          ctx={{ locale, interactions: false, tags }} />)}
        {!results.length && <p role="status">{m.emptyHint}</p>}
      </div>
    </div>
  </PageContainer>
}

function Settings({ locale }: { locale: Locale }) {
  const zh = locale === 'zh'
  return <PageContainer id="settings" className={styles.settings}>
    <section className={styles.panel}>
      <SectionHeader title={zh ? '网站统计' : 'Site statistics'} variant="compact" />
      <div className={styles.metrics}>
        <Metric label={zh ? '收录网站' : 'Listed sites'} value="1,284" />
        <Metric label={zh ? '已填写简介' : 'With descriptions'} value="97.4" unit="%" />
        <Metric label={zh ? '响应时间中位数' : 'Median response'} value="148" unit="ms" />
      </div>
    </section>
    <section className={styles.panel}>
      <SectionHeader title={zh ? '个人设置' : 'Profile settings'} variant="compact" />
      <div className={styles.profile}>
        <Avatar size={40} avatar={sample.avatar} />
        <TextField label={zh ? '显示名称' : 'Display name'} defaultValue={sample.display_name ?? ''} size="compact" />
        <Switch label={zh ? '接收更新提醒' : 'Update notifications'} defaultChecked />
      </div>
    </section>
  </PageContainer>
}
