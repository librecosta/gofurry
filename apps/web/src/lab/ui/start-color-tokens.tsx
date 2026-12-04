import { useEffect, useRef, useState } from 'react'
import { useStartPreferences } from '../../start/preferences'
import styles from './start.module.scss'

const groups = [
  { name: 'Foundation', tokens: [
    ['Page', '--page-background'],
    ['Surface', '--overlay-surface'],
    ['Accent', '--accent'],
    ['Text', '--text'],
    ['Muted text', '--overlay-muted-text'],
  ] },
  { name: 'Interaction', tokens: [
    ['Hover surface', '--overlay-surface-hover'],
    ['Pressed surface', '--overlay-pressed-surface'],
    ['Selected surface', '--overlay-selected-surface'],
    ['Selected text', '--overlay-selected-text'],
    ['Focus indicator', '--overlay-focus'],
  ] },
  { name: 'Search', tokens: [
    ['Category fill', '--search-category-background'],
    ['Category hover', '--search-category-hover'],
    ['Category selected', '--search-category-selected'],
    ['Category selected text', '--search-category-selected-text'],
    ['Category selected in Transparent', '--search-category-transparent-selected'],
    ['Search field', '--search-input-background'],
    ['Search field focus', '--search-input-focus-background'],
    ['Search text', '--search-input-text'],
    ['Search placeholder', '--search-input-placeholder'],
    ['Search focus indicator', '--search-focus-ring'],
  ] },
  { name: 'Materials', tokens: [
    ['Frosted / Liquid fill', '--glass-surface'],
    ['Frosted / Liquid text', '--glass-foreground'],
    ['Transparent fill', '--transparent-glass-background'],
    ['Transparent hover', '--transparent-glass-hover'],
    ['Transparent selected', '--transparent-glass-selected'],
    ['Transparent text', '--transparent-glass-foreground'],
    ['Transparent muted text', '--transparent-glass-muted'],
    ['Solid fill', '--solid-surface'],
    ['Solid field', '--solid-field'],
    ['Solid hover', '--solid-hover'],
    ['Solid selected', '--solid-selected'],
    ['Solid pressed', '--solid-pressed'],
    ['Solid popup', '--solid-popup'],
    ['Solid text', '--solid-text'],
  ] },
  { name: 'Feedback', tokens: [
    ['Field error', '--field-error'],
    ['Progress track', '--progress-track'],
    ['Progress fill', '--progress-fill'],
  ] },
] as const

export function ColorTokensSample() {
  const { theme, colorTheme, startMaterial } = useStartPreferences()
  const sample = useRef<HTMLDivElement>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!sample.current) return
    setValues(Object.fromEntries(Array.from(sample.current.querySelectorAll<HTMLElement>('[data-color-token]'),
      swatch => [swatch.dataset.colorToken, getComputedStyle(swatch).backgroundColor])))
  }, [theme, colorTheme, startMaterial])

  return <div ref={sample} className={styles.tokenGroups}>
    {groups.map(({ name, tokens }) => <section key={name}>
      <h4>{name}</h4>
      <dl className={styles.tokenGrid}>
        {tokens.map(([label, token]) => <div key={token}>
          <dt>{label}</dt>
          <dd className={styles.tokenSample} aria-hidden="true">
            <span data-color-token={token} style={{ backgroundColor: 'var(' + token + ')' }} />
          </dd>
          <dd><code>{token}</code></dd>
          {values[token] && <dd><code>{values[token]}</code></dd>}
        </div>)}
      </dl>
    </section>)}
  </div>
}
