import { useEffect, useState, type ReactNode, type RefObject } from 'react'
import { Link } from '@tanstack/react-router'
import { useSystemTheme, type ThemePreference } from '../../appearance'
import { categoricalPalettes } from '../../main/ui/categorical-colors'
import { mainSections, type MainSection } from './sections'
import { Specimen } from './main-specimen'
import { Actions } from './main-actions'
import { Avatars } from './main-avatars'
import { Scrollbars } from './main-scrollbars'
import { Inputs } from './main-inputs'
import { Choices } from './main-choices'
import { Navigation } from './main-navigation'
import { Overlays } from './main-overlays'
import { Feedback } from './main-feedback'
import { Editorial, Media } from './main-editorial'
import { CollectionCards, GameCards, GameGenreSpecimen, ShowcaseSpecimen, RankingsSpecimen } from './main-games'
import { GameProfileSpecimen } from './main-game-profile'
import { ReviewSamples } from './main-reviews'
import { Advertising } from './main-advertising'
import { DataDisplay } from './main-data-display'
import { Archives } from './main-archives'
import { Reading } from './main-reading'
import { Timelines } from './main-timelines'
import type { ContentSamples } from './content-samples'
import styles from './main.module.scss'

const neutrals = [
  ['Page', 'page-background'], ['Surface', 'surface'], ['Floating', 'floating'], ['Hover / Field', 'surface-hover'],
  ['Selected', 'selected'], ['Divider', 'divider'], ['Text', 'text'], ['Text secondary', 'text-secondary'],
  ['Text muted', 'text-muted'], ['Primary', 'primary'], ['Primary foreground', 'primary-foreground'], ['Link', 'link'],
] as const
const brand = [['Brand orange', 'brand-orange'], ['Brand ink', 'brand-ink']] as const
const statuses = [
  ['Success', 'success', 'Published'], ['Warning', 'warning', 'Review due'], ['Danger', 'danger', 'Unavailable'],
  ['Info', 'info', 'Updated'], ['Neutral', 'neutral', 'Archived'],
] as const
const typeRoles = [
  ['Display', 'display', 'Discover the furry web', '探索兽圈网络'],
  ['H1', 'h1', 'Furry sites and games', '兽圈网站和游戏'],
  ['H2', 'h2', 'Latest announcements', '最新公告'],
  ['H3', 'h3', 'Community spotlights', '社区精选'],
  ['Content title', 'content-title', 'The independent game index', '独立游戏索引'],
  ['Body', 'body', 'Browse community websites and find new releases.', '浏览社区网站，发现新作。'],
  ['Reading', 'reading', 'From small personal sites to full-length games, the community publishes something new every week.', '从个人网站到完整的独立游戏，社区每周都有新的作品。'],
  ['UI / List', 'ui', 'Recently updated', '最近更新'],
  ['Metadata', 'metadata', 'Updated 12 June 2026', '更新于 2026 年 6 月 12 日'],
  ['Caption', 'caption', 'Artwork supplied by the creator', '由创作者提供的插图'],
] as const
const spaces = [4, 8, 12, 16, 20, 24, 32, 40, 48, 64]
const radii = [
  ['Thumbnail', 'radius-thumbnail'], ['Small', 'radius-small'], ['Medium', 'radius-medium'], ['Large', 'radius-large'],
  ['Panel', 'radius-panel'], ['Full', 'radius-full'],
] as const
const surfaces = [
  ['Surround', 'page-surround', 'Frame the centered page without a shadow.'],
  ['Canvas', 'page-background', 'Open reading and list layouts.'],
  ['Light card', 'surface', 'Group a cover and its details as one interactive item.'],
  ['Contextual field', 'field', 'Define an editable area inside a panel.'],
  ['Floating', 'floating', 'Lift a menu or overlay above its surroundings.'],
] as const

const inspected = [
  ...[...neutrals, ...brand, ...radii, ...surfaces].map(([, token]) => token),
  ...statuses.flatMap(([, tone]) => [tone + '-text', tone + '-surface']),
  ...categoricalPalettes.flatMap(palette => [`category-${palette}-text`, `category-${palette}-surface`]),
  ...typeRoles.flatMap(([, role]) => ['size', 'line', 'weight'].map(metric => 'type-' + role + '-' + metric)),
  'type-ui-weight-emphasis',
  ...spaces.map(step => 'space-' + step),
]

type TokenValues = Record<string, string>

export function useMainTokenValues(preview: RefObject<HTMLElement | null>, appearance: ThemePreference) {
  const theme = useSystemTheme(appearance)
  const [values, setValues] = useState<TokenValues>({})
  useEffect(() => {
    if (!preview.current) return
    const style = getComputedStyle(preview.current)
    setValues(Object.fromEntries(inspected.map(token => [token, style.getPropertyValue('--' + token).trim()])))
  }, [preview, appearance, theme])
  return values
}

export const mainSectionViews = {
  colors: Colors,
  typography: Typography,
  spacing: Spacing,
  radius: Radius,
  surfaces: Surfaces,
  scrollbars: Scrollbars,
  actions: Actions,
  avatars: Avatars,
  inputs: Inputs,
  choices: Choices,
  navigation: Navigation,
  overlays: Overlays,
  feedback: Feedback,
  editorial: Editorial,
  'game-cards': GameCards,
  'collection-cards': CollectionCards,
  timelines: Timelines,
  'game-genres': GameGenreSpecimen,
  'game-profile': GameProfileSpecimen,
  'game-showcase': ShowcaseSpecimen,
  'steam-rankings': RankingsSpecimen,
  media: Media,
  reviews: ReviewSamples,
  advertising: Advertising,
  'data-display': DataDisplay,
  archives: Archives,
  reading: Reading,
  components: ComponentDirectory,
} satisfies Record<Exclude<MainSection, 'layouts' | 'account'>, (props: { values: TokenValues; content?: ContentSamples }) => ReactNode>

function Colors({ values }: { values: TokenValues }) {
  return <Specimen id="colors" title="Colors" description="Neutral surfaces and type, with blue links and orange brand ink."
    usage={'color: var(--text);\nbackground: var(--page-background);\na { color: var(--link) }'}>
    <ColorSamples values={values} />
  </Specimen>
}

function Typography({ values }: { values: TokenValues }) {
  return <Specimen id="typography" title="Typography" description="Inter Variable, Noto Sans SC Variable and system monospace."
    usage={'font-size: var(--type-reading-size);\nline-height: var(--type-reading-line);\nfont-weight: var(--type-reading-weight);'}>
    <TypeSamples values={values} />
  </Specimen>
}

function Spacing({ values }: { values: TokenValues }) {
  return <Specimen id="spacing" title="Spacing" description="Use the same scale for gaps, insets and section rhythm."
    usage={'gap: var(--space-12);\npadding: var(--space-24);'}>
    <ul className={styles.spacingScale}>{spaces.map(step => {
      const token = 'space-' + step
      return <li key={step}>
        <span className={styles.spaceBar} style={{ inlineSize: variable(token) }} aria-hidden="true" />
        <TokenCaption token={token} value={values[token]} />
      </li>
    })}</ul>
  </Specimen>
}

function Radius({ values }: { values: TokenValues }) {
  return <Specimen id="radius" title="Radius" description="Keep continuous rows square. Use small corners for thumbnails and round the outer edge of a card once."
    usage={'border-radius: var(--radius-panel);'}>
    <ul className={styles.radiusScale}>{radii.map(([label, token]) => <li key={token}>
      <span aria-hidden="true" style={{ borderRadius: variable(token) }} />
      <strong>{label}</strong>
      <TokenCaption token={token} value={values[token]} />
    </li>)}</ul>
  </Specimen>
}

function Surfaces({ values }: { values: TokenValues }) {
  return <Specimen id="surfaces" title="Surfaces" description="Group with fill and spacing. Keep elevation for floating content."
    usage={'background: var(--floating);\nborder-radius: var(--radius-panel);\nbox-shadow: var(--shadow-floating);'}>
    <div className={styles.surfaceStage}>
      {surfaces.map(([label, token, description]) => <article key={token} className={styles.surface} data-surface={token}
        style={{ backgroundColor: variable(token) }}>
        <h3>{label}</h3>
        <p>{description}</p>
        <TokenCaption token={token} value={values[token]} />
      </article>)}
    </div>
  </Specimen>
}

function ComponentDirectory() {
  return <section className={styles.catalog} id="components" data-gallery-section="components" aria-labelledby="components-title">
    <h2 id="components-title">Component directory</h2>
    <dl>
      <div><dt>Available</dt><dd>
        <ul className={styles.directoryLinks}>
          {mainSections.map(([id, label]) => id !== 'components' &&
            <li key={id}><Link to="/lab/ui/main" search={{ section: id }}>{id === 'actions' ? 'Actions and link variants' : id === 'editorial' ? 'Editorial content and Sites' : label}</Link></li>)}
        </ul>
      </dd></div>
      <div><dt>Modern Editorial</dt><dd>Start with the production component and its tokens. Keep reading surfaces open,
        separate dense lists with fine rules and use a light card for an independent item. Check the usage and source
        links in each section before adding a variant.</dd></div>
    </dl>
  </section>
}

function ColorSamples({ values }: { values: TokenValues }) {
  return <div className={styles.colorGroups}>
    <SwatchGroup title="Neutrals" tokens={neutrals} values={values} />
    <SwatchGroup title="Brand" tokens={brand} values={values} />
    <section className={styles.colorGroup}>
      <h3>Semantic pairs</h3>
      <dl className={styles.statusGrid}>
        {statuses.map(([label, tone, example]) => <div key={tone}>
          <dt>{label}</dt>
          <dd className={styles.statusSample} style={{ color: variable(tone + '-text'), backgroundColor: variable(tone + '-surface') }}>{example}</dd>
          <dd><TokenCaption token={tone + '-text'} value={values[tone + '-text']} /></dd>
          <dd><TokenCaption token={tone + '-surface'} value={values[tone + '-surface']} /></dd>
        </div>)}
      </dl>
    </section>
    <section className={styles.colorGroup}>
      <h3>Categorical colors</h3>
      <dl className={styles.statusGrid}>
        {categoricalPalettes.map(palette => {
          const foreground = `category-${palette}-text`
          const surface = `category-${palette}-surface`
          return <div key={palette}>
            <dt>{palette[0].toUpperCase() + palette.slice(1)}</dt>
            <dd className={styles.statusSample} style={{ color: variable(foreground), backgroundColor: variable(surface) }}>Category label</dd>
            <dd><TokenCaption token={foreground} value={values[foreground]} /></dd>
            <dd><TokenCaption token={surface} value={values[surface]} /></dd>
          </div>
        })}
      </dl>
    </section>
  </div>
}

function SwatchGroup({ title, tokens, values }: {
  title: string; tokens: readonly (readonly [string, string])[]; values: TokenValues
}) {
  return <section className={styles.colorGroup}>
    <h3>{title}</h3>
    <dl className={styles.swatchGrid}>{tokens.map(([label, token]) => <div key={token}>
      <dt>{label}</dt>
      <dd className={styles.swatch} aria-hidden="true" style={{ backgroundColor: variable(token) }} />
      <dd><TokenCaption token={token} value={values[token]} /></dd>
    </div>)}</dl>
  </section>
}

function TypeSamples({ values }: { values: TokenValues }) {
  return <dl className={styles.typeScale}>
    {typeRoles.map(([label, role, english, chinese]) => {
      const token = 'type-' + role
      const weight = values[token + '-weight']
      return <div key={role}>
        <dt>{label}<TokenCaption token={token}
          value={weight && values[token + '-size'] + ' / ' + values[token + '-line'] + ' · ' + weight
            + (role === 'ui' ? '–' + values['type-ui-weight-emphasis'] : '')} /></dt>
        <dd style={{ fontSize: variable(token + '-size'), lineHeight: variable(token + '-line'), fontWeight: variable(token + '-weight') }}>
          <span>{english}</span><span lang="zh-Hans">{chinese}</span>
        </dd>
      </div>
    })}
    <div>
      <dt>Technical<TokenCaption token="font-mono" /></dt>
      <dd className={styles.technical}>HTTP 200 · 48 ms<br />sha256:8e72d4b9</dd>
    </div>
    <div>
      <dt>Tabular figures<code>tabular-nums</code></dt>
      <dd className={styles.figures}><span>1,102</span><span>8,609</span></dd>
    </div>
  </dl>
}

function TokenCaption({ token, value }: { token: string; value?: string }) {
  return <span className={styles.tokenCaption}><code>--{token}</code>{value && <code>{value.startsWith('#') ? value.toUpperCase() : value}</code>}</span>
}

function variable(token: string) {
  return 'var(--' + token + ')'
}
