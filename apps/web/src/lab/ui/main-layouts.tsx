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
import { DocumentScrollGauge } from '../../main/ui/document-scroll-gauge'
import { SegmentedControl } from '../../main/ui/choices'
import { PageContainer } from '../../main/ui/page-container'
import { Prose } from '../../main/ui/reading'
import { GameCard } from '../../games/game-card'
import { PromotionStrip } from '../../navigation/site-promotion'
import { SectionHeader } from '../../main/ui/editorial'
import { galleryGame } from './main-games'
import shell from '../../main/main-site-shell.module.scss'
import directory from '../../catalog/directory.module.scss'
import profile from '../../catalog/site-profile.module.scss'
import overview from '../../games/overview.module.scss'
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

/* PageContainer owns the 1200px outer width and 16–32px safe inset.
   Header owns its compact inset. Workspace panels own their scrolling. */`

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
      const gutter = parseFloat(getComputedStyle(container).paddingInlineStart)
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
            <div><dt>Container width</dt><dd>{pixels(dimensions?.content)}</dd></div>
            <div><dt>Body inset</dt><dd>{pixels(dimensions?.gutter)}</dd></div>
          </dl>
        </div>
      </PageContainer>
    </header>
    <div className={shell.shell}>
      <ExternalLinks locale={locale} dialog={ExternalLinkDialog} preview>
        <GlobalHeader channel={channel} locale={locale} appearance={appearance} contentPreference={contentPreference}
          onAppearanceChange={onAppearanceChange} onLocaleChange={setLocale} onContentPreferenceChange={setContentPreference} />
      </ExternalLinks>
      <ChannelNavigation pathname={pathname} locale={locale} />
      <div className={shell.content} data-centered>
        <PageContainer ref={content} data-layout-slot="content">
          <Preview locale={locale} />
        </PageContainer>
      </div>
      <DocumentScrollGauge centered label="Page scroll progress" />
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
        ['Page insets', 'main/ui/page-container.module.scss'],
        ['MainSiteShell', 'main/main-site-shell.tsx'],
        ['Directory columns', 'catalog/directory.module.scss'],
        ['Profile columns', 'catalog/site-profile.module.scss'],
      ]} usage={usage} />
    </PageContainer>
  </section>
}

function pixels(value: number | undefined) {
  return value === undefined ? '—' : `${Math.round(value * 10) / 10} px`
}

function Discovery({ locale }: { locale: Locale }) {
  return <section className={overview.layout} data-layout-pattern="discovery">
    <SectionHeader title="Discovery" description="Four, two or one column according to available space." />
    <div className={overview.grid}>
      {[0, 1, 2, 3].map(i => <GameCard key={i} game={galleryGame(i, locale)} locale={locale} />)}
    </div>
  </section>
}

function Directory({ locale }: { locale: Locale }) {
  return <div className={directory.directory} data-layout-pattern="directory">
    <aside className={directory.sidebar}>
      <SectionHeader title="Filters" description="The side rail gives way to the mobile toolbar below 1024px." />
    </aside>
    <section className={directory.listing}>
      <PromotionStrip locale={locale} />
      <SectionHeader title="Directory" variant="compact" />
      <div className={directory.grid}>
        {[0, 1, 2].map(i => <GameCard key={i} game={galleryGame(i, locale)} locale={locale} />)}
      </div>
    </section>
  </div>
}

function Profile({ locale }: { locale: Locale }) {
  return <div className={profile.columns} data-layout-pattern="profile">
    <section className={profile.editorial}>
      <SectionHeader title="Profile" description="The reading column and sidebar share a continuous rule." />
      <Prose width="available"><p>On small screens, supporting details follow the introduction.</p></Prose>
    </section>
    <aside className={profile.sidebar}>
      <PromotionStrip locale={locale} />
      <SectionHeader title="Information" variant="compact" />
    </aside>
  </div>
}

function Reading() {
  return <div className={shell.compactPage} data-layout-pattern="reading">
    <Prose as="article" className={styles.reading}>
      <h2>Reading column</h2>
      <p>The outer page stays aligned with the header and footer. The article has its own reading measure
        so long lines remain comfortable on a wide screen.</p>
      <blockquote>Use headings and paragraphs to establish the order of a story.</blockquote>
    </Prose>
  </div>
}

const previews = { discovery: Discovery, directory: Directory, profile: Profile, reading: Reading }
