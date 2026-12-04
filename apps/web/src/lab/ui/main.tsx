import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { readTheme, useSystemTheme, type ThemePreference } from '../../appearance'
import styles from './main.module.scss'

const source = 'https://github.com/librecosta/gofurry/blob/develop/apps/web/src/styles/'
const sections = [
  ['colors', 'Colors'],
  ['typography', 'Typography'],
  ['spacing', 'Spacing'],
  ['radius', 'Radius'],
  ['surfaces', 'Surfaces'],
] as const
const modes = [['light', 'Light'], ['dark', 'Dark'], ['system', 'System']] as const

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
  ['Small', 'radius-small'], ['Medium', 'radius-medium'], ['Large', 'radius-large'],
  ['Panel', 'radius-panel'], ['Full', 'radius-full'],
] as const
const surfaces = [
  ['Canvas', 'page-background', 'Open reading and list layouts.'],
  ['Soft surface', 'surface', 'Group a summary or related information.'],
  ['Contextual field', 'field', 'Define an editable area inside a panel.'],
  ['Floating', 'floating', 'Lift a menu or overlay above its surroundings.'],
] as const

const inspected = [
  ...[...neutrals, ...brand, ...radii, ...surfaces].map(([, token]) => token),
  ...statuses.flatMap(([, tone]) => [tone + '-text', tone + '-surface']),
  ...typeRoles.flatMap(([, role]) => ['size', 'line', 'weight'].map(metric => 'type-' + role + '-' + metric)),
  'type-ui-weight-emphasis',
  ...spaces.map(step => 'space-' + step),
]

type TokenValues = Record<string, string>

export function MainGallery() {
  const [appearance, setAppearance] = useState<ThemePreference>('light')
  const theme = useSystemTheme(appearance)
  const preview = useRef<HTMLElement>(null)
  const [values, setValues] = useState<TokenValues>({})
  useEffect(() => {
    if (!preview.current) return
    const style = getComputedStyle(preview.current)
    setValues(Object.fromEntries(inspected.map(token => [token, style.getPropertyValue('--' + token).trim()])))
  }, [appearance, theme])

  return <main className={styles.layout} ref={preview} data-main-preview-theme={appearance}>
    <aside className={styles.sidebar}>
      <nav aria-label="Main site foundations">
        <p className={styles.navTitle}>Foundations</p>
        {sections.map(([id, label]) => <a key={id} href={'#' + id}>{label}</a>)}
        <a className={styles.catalogLink} href="#components">Component directory</a>
      </nav>
    </aside>
    <div className={styles.content}>
      <header className={styles.intro}>
        <div>
          <h1>Main site foundations</h1>
          <p>Neutral Editorial for GoFurry’s international site.</p>
        </div>
        <RadioGroup aria-label="Preview appearance" className={styles.appearance} value={appearance}
          onValueChange={value => setAppearance(readTheme(value))}>
          {modes.map(([value, label]) => <Radio.Root key={value} value={value}>{label}</Radio.Root>)}
        </RadioGroup>
      </header>

      <Specimen id="colors" title="Colors" description="Neutral surfaces and type, with blue links and orange brand ink."
        usage={'color: var(--text);\nbackground: var(--page-background);\na { color: var(--link); }'}>
        <ColorSamples values={values} />
      </Specimen>

      <Specimen id="typography" title="Typography" description="Inter Variable, Noto Sans SC Variable and system monospace."
        usage={'font-size: var(--type-reading-size);\nline-height: var(--type-reading-line);\nfont-weight: var(--type-reading-weight);'}>
        <TypeSamples values={values} />
      </Specimen>

      <div className={styles.paired}>
        <Specimen id="spacing" title="Spacing" description="Use the same scale for gaps, insets and section rhythm."
          usage={'gap: var(--space-12);\npadding: var(--space-24);'}>
          <ul className={styles.spacingScale}>{spaces.map(step => {
            const token = 'space-' + step
            return <li key={step}>
              <span className={styles.spaceBar} style={{ inlineSize: variable(token) }} aria-hidden="true" />
              <TokenCaption token={token} value={values[token]} />
            </li>
          })}</ul>
        </Specimen>

        <Specimen id="radius" title="Radius" description="Use tighter corners for small targets and larger radii for panels."
          usage={'border-radius: var(--radius-panel);'}>
          <ul className={styles.radiusScale}>{radii.map(([label, token]) => <li key={token}>
            <span aria-hidden="true" style={{ borderRadius: variable(token) }} />
            <strong>{label}</strong>
            <TokenCaption token={token} value={values[token]} />
          </li>)}</ul>
        </Specimen>
      </div>

      <Specimen id="surfaces" title="Surfaces" description="Group with fill and spacing. Keep elevation for floating content."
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

      <section className={styles.catalog} id="components" aria-labelledby="components-title">
        <h2 id="components-title">Component directory</h2>
        <dl>
          <div><dt>Available</dt><dd><a href="#colors">Visual foundations</a></dd></div>
          <div><dt>Planned</dt><dd>Controls, navigation, editorial cards and reading layouts</dd></div>
        </dl>
      </section>
    </div>
  </main>
}

function Specimen({ id, title, description, usage, children }: {
  id: string; title: string; description: string; usage: string; children: ReactNode
}) {
  return <section id={id} className={styles.specimen} aria-labelledby={id + '-title'}>
    <header className={styles.specimenHeader}>
      <h2 id={id + '-title'}>{title}</h2>
      <p>{description}</p>
    </header>
    {children}
    <footer className={styles.specimenFooter}>
      <a href={source + 'tokens.scss'}>Token source <ArrowUpRightIcon size={12} aria-hidden="true" /></a>
      <details><summary>Usage example</summary><pre><code>{usage}</code></pre></details>
    </footer>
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
