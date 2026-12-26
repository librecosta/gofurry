import { useLayoutEffect, useState, type ReactNode } from 'react'
import { HouseIcon } from '@phosphor-icons/react/dist/csr/House'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon'
import { UserIcon } from '@phosphor-icons/react/dist/csr/User'
import { TranslateIcon } from '@phosphor-icons/react/dist/csr/Translate'
import type { Locale, Theme } from '../i18n/preferences'
import styles from './Gallery.module.scss'

const palette = [
  'neutral-0 neutral-25 neutral-50 neutral-100 neutral-150 neutral-300 neutral-500 neutral-700 neutral-750 neutral-800 neutral-900 neutral-950',
  'coral-50 coral-300 coral-700 coral-950',
  'red-300 red-700 amber-300 amber-700 green-300 green-700 blue-300 blue-700',
]

const semantics = [
  'canvas surface sidebar elevated overlay',
  'text text-secondary text-muted text-disabled text-inverse link',
  'border border-subtle divider focus',
  'control-border control-hover-border control-focus-border drop-target drop-invalid',
  'hover active selected disabled accent accent-foreground',
  'danger warning success info',
]

const icons = {
  HouseIcon,
  ImagesSquareIcon,
  ArrowLeftIcon,
  FolderIcon,
  SunIcon,
  MoonIcon,
  UserIcon,
  TranslateIcon,
}
const sizes = [
  'control-small',
  'control-default',
  'control-large',
  'icon-small',
  'icon-default',
  'nav-height',
  'header-height',
  'sidebar-width',
  'sidebar-collapsed',
  'sidebar-footer',
  'shell-rule',
]
const radii = ['radius-small', 'radius-control', 'radius-overlay', 'radius-round', 'menu-radius']
const spaces = [...Array.from({ length: 8 }, (_, i) => 'space-' + (i + 1)), 'menu-padding', 'menu-gap']

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.group}>
      <h2>{title}</h2>
      {children}
    </section>
  )
}

// Resolve the same custom properties as the product, including media-query overrides.
function useTokens(theme: Theme) {
  const [values, setValues] = useState<Record<string, string>>({})
  useLayoutEffect(() => {
    const media = ['(prefers-color-scheme: dark)', '(prefers-reduced-motion: reduce)'].map(query =>
      matchMedia(query),
    )
    function read() {
      const root = getComputedStyle(document.documentElement)
      const names = [...palette, ...semantics]
        .join(' ')
        .split(' ')
        .concat(
          sizes,
          radii,
          spaces,
          'type-title',
          'type-section',
          'type-ui-size',
          'type-caption',
          'type-control',
          'type-navigation',
          'motion-fast',
          'motion-panel',
          'ease-out',
          'font-ui',
        )
      setValues(Object.fromEntries(names.map(name => [name, root.getPropertyValue('--' + name).trim()])))
    }
    const frame = requestAnimationFrame(read)
    import.meta.hot?.on('vite:afterUpdate', read)
    media.forEach(m => m.addEventListener('change', read))
    window.addEventListener('resize', read)
    return () => {
      cancelAnimationFrame(frame)
      import.meta.hot?.off('vite:afterUpdate', read)
      media.forEach(m => m.removeEventListener('change', read))
      window.removeEventListener('resize', read)
    }
  }, [theme])
  return values
}

export function Foundations({ section, locale, theme }: { section: string; locale: Locale; theme: Theme }) {
  const zh = locale === 'zh'
  const values = useTokens(theme)
  if (section === 'palette' || section === 'semantic') {
    const base = section === 'palette'
    const titles = base
      ? zh
        ? ['中性色', '品牌强调色', '反馈色']
        : ['Neutrals', 'Brand accent', 'Feedback']
      : zh
        ? ['背景与表面', '文字', '边界与焦点', '控件与拖放', '交互状态', '反馈']
        : ['Surfaces', 'Text', 'Borders & focus', 'Controls & drop targets', 'Interaction', 'Feedback']
    return (base ? palette : semantics).map((line, i) => (
      <Group key={line} title={titles[i]}>
        <div className={styles.swatches}>
          {line.split(' ').map(name => (
            <div key={name}>
              <div className={styles.swatch} style={{ background: 'var(--' + name + ')' }} />
              <code>--{name}</code>
              <small>{values[name]}</small>
            </div>
          ))}
        </div>
      </Group>
    ))
  }
  if (section === 'typography')
    return (
      <>
        <Group title={values['font-ui'] ?? 'Typography'}>
          {['title', 'section', 'ui-size', 'navigation', 'control', 'caption'].map((role, i) => {
            const weight = ['title', 'emphasis', 'body', 'emphasis', 'control', 'body'][i]
            const name = 'type-' + role
            return (
              <div className={styles.type} key={role}>
                <div>
                  <code>--{name}</code>
                  <small>
                    {values[name]} · {weight}
                  </small>
                </div>
                <span
                  style={{
                    fontSize: 'var(--' + name + ')',
                    fontWeight:
                      weight === 'emphasis'
                        ? 'var(--type-ui-weight-emphasis)'
                        : 'var(--weight-' + weight + ')',
                    lineHeight: i < 2 ? 'var(--leading-title)' : 'var(--leading-body)',
                  }}
                >
                  {zh ? '图库 · 海边与山野' : 'Gallery · Coast and hills'}　作品 0123
                </span>
              </div>
            )
          })}
        </Group>
      </>
    )
  if (section === 'metrics')
    return (
      <>
        <Group title={zh ? '间距 · Spacing' : 'Spacing'}>
          <div className={styles.measures}>
            {spaces.map(name => (
              <div key={name}>
                <div className={styles.space} style={{ width: 'var(--' + name + ')' }} />
                <code>--{name}</code>
                <small>{values[name]}</small>
              </div>
            ))}
          </div>
        </Group>
        <Group title={zh ? '圆角 · Radius' : 'Radius'}>
          <div className={styles.measures}>
            {radii.map(name => (
              <div key={name}>
                <div className={styles.radius} style={{ borderRadius: 'var(--' + name + ')' }} />
                <code>--{name}</code>
                <small>{values[name]}</small>
              </div>
            ))}
          </div>
        </Group>
        <Group title={zh ? '尺寸 · Sizing' : 'Sizing'}>
          <div className={styles.measures}>
            {sizes.map(name => (
              <div key={name}>
                <div
                  className={styles.size}
                  style={
                    name === 'sidebar-width' || name === 'sidebar-collapsed'
                      ? { width: 'var(--' + name + ')' }
                      : { height: 'var(--' + name + ')' }
                  }
                />
                <code>--{name}</code>
                <small>{values[name]}</small>
              </div>
            ))}
          </div>
        </Group>
      </>
    )
  return (
    <>
      <Group title={zh ? '层级 · Elevation' : 'Elevation'}>
        <div className={styles.row}>
          <div className={styles.surface}>--surface</div>
          <div className={styles.floating}>--shadow-floating</div>
        </div>
      </Group>
      <Group title={zh ? '动效 · Motion' : 'Motion'}>
        <div className={styles.row}>
          {['motion-fast', 'motion-panel'].map(key => (
            <button
              type="button"
              key={key}
              className={styles.motion}
              style={{ transitionDuration: 'var(--' + key + ')' }}
            >
              --{key} · {values[key]}
            </button>
          ))}
          <code>{values['ease-out']}</code>
        </div>
      </Group>
      <Group title="Phosphor Icons">
        <div className={styles.measures}>
          {Object.entries(icons).map(([key, Icon]) => (
            <div key={key}>
              <Icon />
              <code>{key}</code>
            </div>
          ))}
        </div>
      </Group>
    </>
  )
}
