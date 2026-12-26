import { useLayoutEffect, useEffect, useRef, useState, type UIEvent } from 'react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { ArrowsOutSimpleIcon } from '@phosphor-icons/react/dist/csr/ArrowsOutSimple'
import { ArrowsInSimpleIcon } from '@phosphor-icons/react/dist/csr/ArrowsInSimple'
import { ArrowsLeftRightIcon } from '@phosphor-icons/react/dist/csr/ArrowsLeftRight'
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { GalleryScene } from './GalleryScene'
import { Controls, Typography, Overlay } from './Scenes'
import { Inspector } from './Inspector'
import { colors, names, palette, type Scheme, type Theme } from './palette'
import type { Locale } from '../../i18n/preferences'
import styles from './Lab.module.scss'

const schemes = Object.keys(names) as Scheme[]
const scenes = ['gallery', 'controls', 'type', 'inspector'] as const
type Scene = (typeof scenes)[number]
const titles = {
  en: ['Workspace & gallery', 'Controls & overlays', 'Typography & surfaces', 'Palette Inspector'],
  zh: ['工作台与图库', '控件与浮层', '文字与表面', '颜色检查'],
}
function read(hash: string) {
  const query = new URLSearchParams(hash.split('?')[1])
  const scheme = query.get('palette') as Scheme
  const compare = query.get('compare') as Scheme
  const scene = query.get('scene') as Scene
  const first = schemes.includes(scheme) ? scheme : 'a'
  return {
    first,
    second: schemes.includes(compare) && compare !== first ? compare : null,
    theme: (query.get('theme') === 'light' ? 'light' : 'dark') as Theme,
    scene: scenes.includes(scene) ? scene : ('gallery' as const),
    compact: query.get('rail') === '1',
    immersive: query.get('full') === '1',
  }
}
type Settings = ReturnType<typeof read>
export type Panel = 'menu' | 'dialog' | 'account' | 'folders' | null
export type Demo = {
  zh: boolean
  panel: Panel
  show: (value: Panel) => void
  term: string
  search: (s: string) => void
}

export default function ColorLab({ hash, locale }: { hash: string; locale: Locale }) {
  const { first, second, scene, theme, compact, immersive } = read(hash)
  const zh = locale === 'zh'
  const [panel, show] = useState<Panel>(null)
  const [term, search] = useState('')
  const [selected, select] = useState(1)
  const [expanded, expand] = useState(true)
  const [sort, sortBy] = useState(0)
  const container = useRef<HTMLDivElement>(null)
  const demo = { zh, panel, show, term, search }
  const label = zh ? '返回 UI Gallery' : 'Back to UI Gallery'
  const full = immersive ? (zh ? '退出沉浸' : 'Exit preview') : zh ? '沉浸预览' : 'Immersive preview'
  function update(change: Partial<Settings>) {
    const s = { first, second, scene, theme, compact, immersive, ...change }
    const params = new URLSearchParams({ palette: s.first, theme: s.theme })
    if (s.second) params.set('compare', s.second)
    if (s.scene !== 'gallery') params.set('scene', s.scene)
    if (s.compact) params.set('rail', '1')
    if (s.immersive) params.set('full', '1')
    location.hash = 'color-lab?' + params
  }
  function choose(value: Scheme) {
    update({ first: value, second: value === second ? first : second })
  }
  useEffect(() => {
    show(null)
  }, [scene])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
      if (e.key === 'Escape') {
        if (panel) show(null)
        else if (immersive) update({ immersive: false })
        return
      }
      if (
        panel ||
        !(e.target instanceof HTMLElement) ||
        e.target.isContentEditable ||
        e.target.closest(
          'input,textarea,select,[role="textbox"],[role="menu"],[role="dialog"],[data-popup-open]',
        )
      )
        return
      if (/^[0-3]$/.test(e.key)) {
        e.preventDefault()
        choose(schemes[Number(e.key)])
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [hash, panel])
  // Both columns have identical content. Mirror only the matching scroll surface.
  function sync(e: UIEvent) {
    const el = e.target as HTMLElement
    if (!second || !el.dataset.sync) return
    for (const peer of container.current!.querySelectorAll<HTMLElement>(
      '[data-sync="' + el.dataset.sync + '"]',
    )) {
      if (peer !== el && Math.abs(peer.scrollTop - el.scrollTop) > 1) peer.scrollTop = el.scrollTop
    }
  }
  useLayoutEffect(() => {
    if (!second) return
    const [left, right] = container.current!.children
    for (const el of left.querySelectorAll<HTMLElement>('[data-sync]')) {
      const peer = right.querySelector<HTMLElement>('[data-sync="' + el.dataset.sync + '"]')
      if (peer) peer.scrollTop = el.scrollTop
    }
  }, [second])
  const switchMode = (
    <button type="button" title={full} aria-label={full} onClick={() => update({ immersive: !immersive })}>
      {immersive ? <ArrowsInSimpleIcon /> : <ArrowsOutSimpleIcon />}
    </button>
  )
  return (
    <div className={styles.lab} style={colors('current', theme)}>
      {!immersive ? (
        <header className={styles.toolbar}>
          <div className={styles.top}>
            <a href="#palette" title={label} aria-label={label}>
              <ArrowLeftIcon />
              <strong>Color Lab</strong>
            </a>
            <div className={styles.segment} aria-label={zh ? '方案' : 'Palette'} role="group">
              {schemes.map((id, i) => (
                <button key={id} title={String(i)} aria-pressed={first === id} onClick={() => choose(id)}>
                  {names[id]}
                </button>
              ))}
            </div>
            <div className={styles.segment}>
              <button aria-pressed={theme === 'light'} onClick={() => update({ theme: 'light' })}>
                <SunIcon />
                Light
              </button>
              <button aria-pressed={theme === 'dark'} onClick={() => update({ theme: 'dark' })}>
                <MoonIcon />
                Dark
              </button>
            </div>
            <div className={styles.segment}>
              <button aria-pressed={!second} onClick={() => update({ second: null })}>
                Single
              </button>
              <button
                aria-pressed={!!second}
                onClick={() => {
                  if (!second) update({ second: first === 'current' ? 'a' : first === 'a' ? 'b' : 'a' })
                }}
              >
                Compare
              </button>
            </div>
            {switchMode}
          </div>
          <div className={styles.bar}>
            <nav>
              {scenes.map((id, i) => (
                <button
                  key={id}
                  aria-current={scene === id ? 'page' : undefined}
                  onClick={() => update({ scene: id })}
                >
                  {titles[locale][i]}
                </button>
              ))}
            </nav>
            {second ? (
              <div className={styles.pair}>
                <strong>{names[first]}</strong>
                <button aria-label={zh ? '交换方案' : 'Swap palettes'} onClick={() => choose(second)}>
                  <ArrowsLeftRightIcon />
                </button>
                <select
                  aria-label={zh ? '对照方案' : 'Compare with'}
                  value={second}
                  onChange={e => update({ second: e.target.value as Scheme })}
                >
                  {schemes.map(id => (
                    <option key={id} value={id} disabled={id === first}>
                      {names[id]}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className={styles.hint}>
                <kbd>0</kbd> – <kbd>3</kbd> {zh ? '切换配色' : 'Switch palette'}
              </span>
            )}
          </div>
        </header>
      ) : (
        <div className={styles.exit}>{switchMode}</div>
      )}
      <div ref={container} className={styles.panes} data-compare={!!second} onScrollCapture={sync}>
        {(second ? [first, second] : [first]).map((id, i) => (
          <section
            key={i}
            aria-label={names[id]}
            data-color-preview={id}
            style={colors(id, theme)}
            className={styles.pane}
          >
            {second && (
              <div className={styles.legend}>
                {names[id]}
                <span>{theme === 'dark' ? 'Dark' : 'Light'}</span>
              </div>
            )}
            {scene === 'gallery' ? (
              <GalleryScene
                {...demo}
                compact={compact}
                toggle={() => update({ compact: !compact })}
                selected={selected}
                select={select}
                expanded={expanded}
                expand={expand}
                sort={sort}
                sortBy={sortBy}
              />
            ) : (
              <div className={styles.scroller} data-sync="content" key={scene}>
                {scene === 'controls' ? (
                  <Controls {...demo} />
                ) : scene === 'type' ? (
                  <Typography zh={zh} />
                ) : (
                  <Inspector zh={zh} values={palette(id, theme)} />
                )}
              </div>
            )}
            <Overlay {...demo} />
          </section>
        ))}
      </div>
    </div>
  )
}
