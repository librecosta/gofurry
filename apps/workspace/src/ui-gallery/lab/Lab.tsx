import { useEffect, useLayoutEffect, useRef, useState, type UIEvent } from 'react'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { ArrowsOutSimpleIcon } from '@phosphor-icons/react/dist/csr/ArrowsOutSimple'
import { ArrowsInSimpleIcon } from '@phosphor-icons/react/dist/csr/ArrowsInSimple'
import { ArrowsLeftRightIcon } from '@phosphor-icons/react/dist/csr/ArrowsLeftRight'
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { GalleryScene } from './GalleryScene'
import { Menus, EditForm, Overlay, Surfaces } from './Scenes'
import { TypeSpecimen, Scale } from './Specimens'
import { Inspector } from './Inspector'
import { colors, palette, type Theme } from './palette'
import { densities, metrics, names, type Density } from './density'
import styles from './Lab.module.scss'
import './preview.scss'

const tabs = {
  gallery: ['图库工作台', 'Workspace'],
  files: ['文件列表', 'File list'],
  menus: ['菜单与文件夹', 'Menus & folders'],
  form: ['表单与弹窗', 'Form & dialog'],
  type: ['文字排版', 'Typography'],
  scale: ['基础尺度', 'Scale'],
}
const colorTabs = {
  surfaces: ['表面与文字', 'Surfaces & type'],
  inspector: ['语义颜色与对比度', 'Tokens & contrast'],
}
type Scene = keyof typeof tabs | keyof typeof colorTabs

function read(hash: string) {
  const [route, query] = hash.split('?')
  const params = new URLSearchParams(query)
  const isColor = route !== '#density'
  const density = params.get('density') as Density
  const first = !isColor && densities.includes(density) ? density : 'standard'
  const compare = params.get('compare') as Density
  const id = params.get('scene') as Scene
  const scene = Object.prototype.hasOwnProperty.call(isColor ? colorTabs : tabs, id)
    ? id
    : isColor
      ? 'surfaces'
      : 'gallery'
  return {
    first,
    isColor,
    second: !isColor && densities.includes(compare) && first !== compare ? compare : null,
    theme: (params.get('theme') === 'light' ? 'light' : 'dark') as Theme,
    zh: params.get('lang') !== 'en',
    scene: scene as Scene,
    rail: params.get('rail') === '1',
    full: params.get('full') === '1',
  }
}
type Settings = ReturnType<typeof read>
export type Panel = 'menu' | 'account' | 'dialog' | 'folder' | 'filters' | 'tags' | 'upload' | null
function useSample(zh: boolean) {
  const [panel, show] = useState<Panel>(null)
  const [term, search] = useState('')
  const [selected, select] = useState(1)
  const [expanded, expand] = useState(true)
  const [treeOpen, setTreeOpen] = useState(true)
  const [sort, sortBy] = useState(0)
  const [folder, rename] = useState('Hokkaido')
  const [target, pick] = useState(1)
  const [filename, edit] = useState('2026 冬季旅行 · Hokkaido.webp')
  const [tag, setTag] = useState('Winter')
  const [saved, save] = useState(false)
  return {
    zh,
    panel,
    show,
    term,
    search,
    selected,
    select,
    expanded,
    treeOpen,
    setTreeOpen,
    expand,
    sort,
    sortBy,
    folder,
    rename,
    target,
    pick,
    filename,
    edit,
    tag,
    setTag,
    saved,
    save,
  }
}
export type Demo = ReturnType<typeof useSample>

export default function Lab({ hash }: { hash: string }) {
  const state = read(hash)
  const { first, isColor, second, theme, scene, zh, rail, full } = state
  const container = useRef<HTMLDivElement>(null)
  const demo = useSample(zh)
  const { panel, show } = demo
  const title = isColor ? 'Neutral Graphite' : 'Density Lab'
  const exit = full ? (zh ? '退出沉浸' : 'Exit preview') : zh ? '沉浸预览' : 'Immersive preview'
  function update(change: Partial<Settings>) {
    const s = { ...state, ...change }
    const params = new URLSearchParams({ theme: s.theme })
    if (!s.isColor) {
      params.set('density', s.first)
      if (s.second) params.set('compare', s.second)
      if (s.rail) params.set('rail', '1')
    }
    if (!s.zh) params.set('lang', 'en')
    if (s.full) params.set('full', '1')
    if (s.scene !== 'gallery' && s.scene !== 'surfaces') params.set('scene', s.scene)
    location.hash = (s.isColor ? 'colors' : 'density') + '?' + params
  }
  function choose(next: Density) {
    update({ first: next, second: next === second ? first : second })
  }
  useEffect(() => {
    show(null)
  }, [scene, show])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
      if (e.key === 'Escape') {
        if (panel) show(null)
        else if (full) update({ full: false })
        return
      }
      if (
        isColor ||
        panel ||
        !(e.target instanceof HTMLElement) ||
        e.target.isContentEditable ||
        e.target.closest(
          'input,textarea,select,[role="textbox"],[role="dialog"],[role="menu"],[data-popup-open],[data-sample-menu]',
        )
      )
        return
      if (/^[1-3]$/.test(e.key)) {
        e.preventDefault()
        choose(densities[Number(e.key) - 1])
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [hash, panel])
  // Match relative positions because the same rows have different heights.
  function sync(el: HTMLElement) {
    if (!second || !el.dataset?.sync || el.scrollHeight <= el.clientHeight) return
    const progress = el.scrollTop / (el.scrollHeight - el.clientHeight)
    for (const peer of container.current!.querySelectorAll<HTMLElement>(
      '[data-sync="' + el.dataset.sync + '"]',
    )) {
      const next = progress * (peer.scrollHeight - peer.clientHeight)
      if (peer !== el && Math.abs(peer.scrollTop - next) > 1) peer.scrollTop = next
    }
  }
  useLayoutEffect(() => {
    if (second) container.current!.children[0].querySelectorAll<HTMLElement>('[data-sync]').forEach(sync)
  }, [first, second, rail, zh, full])
  const mode = (
    <button title={exit} aria-label={exit} onClick={() => update({ full: !full })}>
      {full ? <ArrowsInSimpleIcon /> : <ArrowsOutSimpleIcon />}
    </button>
  )
  const menu = isColor ? colorTabs : tabs
  return (
    <div className={styles.lab} style={colors(theme)} lang={zh ? 'zh-CN' : 'en'}>
      {full ? (
        <div className={styles.exit}>{mode}</div>
      ) : (
        <header className={styles.toolbar}>
          <div className={styles.top}>
            <a href="#palette" title="UI Gallery" aria-label={zh ? '返回 UI Gallery' : 'Back to UI Gallery'}>
              <ArrowLeftIcon />
              <strong>{title}</strong>
            </a>
            {!isColor && (
              <div className={styles.segment}>
                {densities.map((d, i) => (
                  <button key={d} title={String(i + 1)} aria-pressed={first === d} onClick={() => choose(d)}>
                    {names[d]}
                  </button>
                ))}
              </div>
            )}
            <div className={styles.segment + ' ' + styles.themes}>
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
              <button aria-pressed={zh} onClick={() => update({ zh: true })}>
                中文
              </button>
              <button aria-pressed={!zh} onClick={() => update({ zh: false })}>
                English
              </button>
            </div>
            {!isColor && (
              <div className={styles.segment}>
                <button aria-pressed={!second} onClick={() => update({ second: null })}>
                  Single
                </button>
                <button
                  aria-pressed={!!second}
                  onClick={() =>
                    update({ second: second ?? (first === 'standard' ? 'comfortable' : 'standard') })
                  }
                >
                  Compare
                </button>
              </div>
            )}
            {mode}
          </div>
          <div className={styles.bar}>
            <nav>
              {Object.entries(menu).map(([id, label]) => (
                <button
                  key={id}
                  aria-current={id === scene ? 'page' : undefined}
                  onClick={() => update({ scene: id as Scene })}
                >
                  {label[zh ? 0 : 1]}
                </button>
              ))}
            </nav>
            {second ? (
              <div className={styles.pair}>
                <span>{names[first]}</span>
                <button aria-label={zh ? '交换密度' : 'Swap densities'} onClick={() => choose(second)}>
                  <ArrowsLeftRightIcon />
                </button>
                <select
                  aria-label={zh ? '对照密度' : 'Compare with'}
                  value={second}
                  onChange={e => update({ second: e.target.value as Density })}
                >
                  {densities.map(d => (
                    <option key={d} value={d} disabled={first === d}>
                      {names[d]}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span className={styles.hint}>
                {isColor
                  ? zh
                    ? '颜色已确认 · 正式工作台尚未迁移'
                    : 'Confirmed colors · Not yet in production'
                  : zh
                    ? '实验尺度 · 1 / 2 / 3 切换'
                    : 'Experimental · Switch with 1 / 2 / 3'}
              </span>
            )}
          </div>
        </header>
      )}
      <div
        className={styles.panes}
        ref={container}
        data-compare={!!second}
        onScrollCapture={(e: UIEvent) => sync(e.target as HTMLElement)}
      >
        {(second ? [first, second] : [first]).map((d, i) => (
          <section
            key={i}
            className={styles.pane}
            aria-label={isColor ? title : names[d]}
            data-density={d}
            style={metrics(d)}
          >
            {second && (
              <div className={styles.legend}>
                {names[d]}
                <span>Neutral Graphite</span>
              </div>
            )}
            {scene === 'gallery' || scene === 'files' ? (
              <GalleryScene
                {...demo}
                compact={rail}
                toggle={() => update({ rail: !rail })}
                files={scene === 'files'}
              />
            ) : (
              <div key={scene} data-sync="content" className={styles.scroller}>
                {scene === 'type' ? (
                  <TypeSpecimen density={d} zh={zh} />
                ) : scene === 'scale' ? (
                  <Scale zh={zh} />
                ) : scene === 'inspector' ? (
                  <Inspector values={palette(theme)} zh={zh} />
                ) : scene === 'surfaces' ? (
                  <Surfaces zh={zh} />
                ) : scene === 'menus' ? (
                  <Menus {...demo} />
                ) : (
                  <EditForm {...demo} />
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
