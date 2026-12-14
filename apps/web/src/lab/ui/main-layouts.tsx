import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import type { ThemePreference } from '../../appearance'
import type { Locale } from '../../locale-path'
import { ExternalLinks } from '../../external-links'
import { ExternalLinkDialog } from '../../main/ui/external-link-dialog'
import { ChannelNavigation } from '../../main/channel-navigation'
import { channelDestinations } from '../../main/destinations'
import { GlobalFooter } from '../../main/global-footer'
import { GlobalHeader, type MainContentPreference } from '../../main/global-header'
import { SegmentedControl } from '../../main/ui/choices'
import { PageContainer } from '../../main/ui/page-container'
import { Prose } from '../../main/ui/reading'
import { usePreferences } from '../../preferences'
import { SpecimenFooter } from './main-specimen'
import styles from './main-layouts.module.scss'

const patterns = [
  { value: 'discovery', label: 'Discovery' },
  { value: 'directory', label: 'Directory' },
  { value: 'profile', label: 'Profile' },
  { value: 'reading', label: 'Reading' },
] as const

const channels = [
  { value: 'home', label: 'Home' },
  { value: 'sites', label: 'Sites' },
  { value: 'games', label: 'Games' },
] as const

const usage = `import { GlobalHeader } from './main/global-header'
import { ChannelNavigation } from './main/channel-navigation'
import { GlobalFooter } from './main/global-footer'
import { PageContainer } from './main/ui/page-container'

<GlobalHeader channel={channel} locale={locale}
  appearance={appearance} contentPreference={contentPreference}
  onLocaleChange={setLocale} onAppearanceChange={setAppearance}
  onContentPreferenceChange={setContentPreference} />
<ChannelNavigation pathname={pathname} locale={locale} />
<main><PageContainer>…</PageContainer></main>
<GlobalFooter locale={locale} />

/* Use var(--page-column-gap) between columns and
   var(--page-section-gap) between major sections. */`

type Pattern = (typeof patterns)[number]['value']
type Dimensions = { viewport: number; content: number; gutter: number }

export function Layouts({ appearancePicker, appearance, onAppearanceChange }: {
  appearancePicker: ReactNode
  appearance: ThemePreference
  onAppearanceChange: (appearance: ThemePreference) => void
}) {
  const [pattern, setPattern] = useState<Pattern>('discovery')
  const [pathname, setPathname] = useState('/')
  const [locale, setLocale] = useState<Locale>('en')
  const [contentPreference, setContentPreference] = useState<MainContentPreference>('SFW')
  const [dimensions, setDimensions] = useState<Dimensions>()
  const content = useRef<HTMLDivElement>(null)
  const Preview = previews[pattern]
  const [, pathChannel] = pathname.split('/')
  const channel = pathChannel === 'sites' || pathChannel === 'games' ? pathChannel : 'home'

  useEffect(() => {
    const container = content.current
    if (!container) return

    const measure = () => {
      const rect = container.getBoundingClientRect()
      const viewport = window.innerWidth
      const gutter = rect.left
      setDimensions(previous => previous?.viewport === viewport && previous.content === rect.width
        && previous.gutter === gutter ? previous : { viewport, content: rect.width, gutter })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    window.addEventListener('resize', measure)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  return <section className={styles.layouts} data-gallery-section="layouts" aria-labelledby="layouts-title">
    <header className={styles.toolbar}>
      <PageContainer className={styles.toolbarContent}>
        <div className={styles.toolbarRow}>
          <Link className={styles.back} to="/lab/ui/main" search={{}}><ArrowLeftIcon size={16} aria-hidden="true" /> Back to Gallery</Link>
          {appearancePicker}
        </div>
        <div className={styles.toolbarRow}>
          <div className={styles.mode}>
            <h1 id="layouts-title">Layouts</h1>
            <div className={styles.previewControl}>
              <span>Layout pattern</span>
              <SegmentedControl label="Layout pattern" choices={patterns} value={pattern} onChange={setPattern} />
            </div>
            <div className={styles.previewControl}>
              <span>Current channel</span>
              <SegmentedControl label="Current channel" choices={channels} value={channel}
                onChange={next => setPathname(next === 'home' ? '/' : `/${next}`)} />
            </div>
            {channel !== 'home' && <div className={styles.previewControl}>
              <span>Current section</span>
              <SegmentedControl label="Current section" choices={channelDestinations[channel].items.map(item => ({
                value: item.path,
                label: item.label[locale],
              }))} value={pathname} onChange={setPathname} />
            </div>}
          </div>
          <dl className={styles.dimensions}>
            <div><dt>Viewport width</dt><dd>{pixels(dimensions?.viewport)}</dd></div>
            <div><dt>Content width</dt><dd>{pixels(dimensions?.content)}</dd></div>
            <div><dt>Gutter</dt><dd>{pixels(dimensions?.gutter)}</dd></div>
          </dl>
        </div>
      </PageContainer>
    </header>
    <div className={styles.stage}>
      <ExternalLinks locale={locale} dialog={ExternalLinkDialog} preview>
        <GlobalHeader channel={channel} locale={locale} appearance={appearance} contentPreference={contentPreference}
          onAppearanceChange={onAppearanceChange} onLocaleChange={setLocale} onContentPreferenceChange={setContentPreference} />
      </ExternalLinks>
      <ChannelNavigation pathname={pathname} locale={locale} />
      <PageContainer ref={content} className={styles.previewContent} data-layout-slot="content">
        <Preview />
      </PageContainer>
      <GlobalFooter locale={locale} />
    </div>
    <PageContainer className={styles.reference}>
      <SpecimenFooter sources={[
        ['Global Header source', 'main/global-header.tsx'],
        ['Global search', 'main/search/header-search.tsx'],
        ['Home mega menu', 'main/home-mega-menu.tsx'],
        ['Channel Navigation source', 'main/channel-navigation.tsx'],
        ['Global Footer source', 'main/global-footer.tsx'],
        ['PageContainer source', 'main/ui/page-container.tsx'],
        ['Spatial tokens', 'styles/tokens.scss'],
        ['Layout patterns', 'lab/ui/main-layouts.module.scss'],
      ]} usage={usage} />
    </PageContainer>
  </section>
}

function pixels(value: number | undefined) {
  return value === undefined ? '—' : `${Math.round(value * 10) / 10} px`
}

function Discovery() {
  return <div className={styles.discovery} data-layout-pattern="discovery">
    <div className={styles.features}>
      <div className={styles.feature}>Primary feature</div>
      <div className={styles.supporting}>Supporting feature</div>
    </div>
    <div className={styles.grid} aria-label="Content grid" role="group">
      {[1, 2, 3, 4].map(item => <div key={item} className={styles.gridItem} aria-hidden="true">
        <div className={styles.thumbnail} /><Lines count={2} />
      </div>)}
    </div>
  </div>
}

function Directory() {
  return <div className={styles.directory} data-layout-pattern="directory">
    <aside className={styles.rail} aria-label="Filters">Filters<Lines count={5} /></aside>
    <div className={styles.results} aria-label="Directory results" role="group">
      {[1, 2, 3, 4, 5, 6].map(item => <div className={styles.result} key={item} aria-hidden="true" />)}
    </div>
  </div>
}

function Profile() {
  return <div className={styles.profile} data-layout-pattern="profile">
    <div className={styles.profileContent}>
      <div className={styles.feature}>Main content</div>
      <Lines count={4} />
    </div>
    <aside className={styles.rail} aria-label="Profile context">Context<Lines count={5} /></aside>
  </div>
}

function Reading() {
  return <div data-layout-pattern="reading">
    <Prose as="article" className={styles.reading}>
      <h2>Reading column</h2>
      <Lines count={4} />
      <div className={styles.readingMedia} aria-hidden="true" />
      <Lines count={3} />
    </Prose>
  </div>
}

function Lines({ count }: { count: number }) {
  return <div className={styles.lines} aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <span key={index} />)}
  </div>
}

const previews = { discovery: Discovery, directory: Directory, profile: Profile, reading: Reading }
