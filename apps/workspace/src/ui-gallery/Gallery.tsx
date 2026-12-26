import { lazy, useEffect, useRef, useState } from 'react'
import { Preferences } from '../app/shell/menus'
import { usePreferences } from '../i18n/preferences'
import { PageHeader } from '../ui/components/Layout'
import symbol from '../assets/symbol.svg'
import { Controls, FolderSamples, UploadSamples } from './GalleryControls'
import { Foundations } from './Foundations'
import { Actions, Feedback, PreferenceSamples, Identity, Layout, Navigation, SampleShell } from './Samples'
import styles from './Gallery.module.scss'

const Lab = lazy(() => import('./lab/Lab'))
const experiments = [
  ['colors', 'Colors', '色彩 · Neutral Graphite'],
  ['density', 'Density Lab', 'Density Lab'],
  ['density?scene=type', 'Typography', '文字排版'],
  ['density?scene=scale', 'Spacing, radius & icons', '间距、圆角与图标'],
]

const sections = [
  [
    'palette',
    'Production palette',
    '正式版色阶',
    'Live Workspace tokens. Neutral Graphite is only in the design lab.',
    '正式工作台仍使用以下色阶。Neutral Graphite 仅用于设计实验。',
  ],
  [
    'semantic',
    'Semantic colors',
    '语义颜色',
    'Values resolve against the current theme.',
    '用途与色值随当前主题呈现。',
  ],
  [
    'typography',
    'Production typography',
    '正式版文字',
    'Type roles, weights and multilingual fallback.',
    '文字层级、字重与多语言回退。',
  ],
  [
    'metrics',
    'Spacing & sizing',
    '间距与尺寸',
    'Spacing, corner radii and control dimensions.',
    '间距、圆角和控件尺寸对照。',
  ],
  [
    'motion',
    'Elevation, motion & icons',
    '层级、动效与图标',
    'Hover or focus to try the motion settings.',
    '悬停或聚焦，体验当前系统下的过渡效果。',
  ],
  [
    'actions',
    'Actions',
    '操作按钮',
    'Hover, press or use Tab and Enter. Actions only update the counter.',
    '可悬停、按下或使用 Tab 和 Enter。操作只更新计数。',
  ],
  [
    'navigation',
    'Navigation',
    '导航',
    'Scroll and toggle the sidebar below. Below 841 px, open the drawer in the header.',
    '滚动或折叠下方侧栏。宽度低于 841 像素时，从顶部打开导航抽屉。',
  ],
  [
    'identity',
    'Identity',
    '账户入口',
    'Image, default and failed-image fallback. Open either sample menu.',
    '正常、默认与加载失败的头像。点击示例账户打开菜单。',
  ],
  [
    'preferences',
    'Preferences',
    '偏好设置',
    'Use the gear or the account menu. Changes only affect UI Gallery.',
    '从齿轮或账户菜单打开设置。更改仅在 UI Gallery 内生效。',
  ],
  [
    'feedback',
    'Feedback',
    '反馈提示',
    'Hover or use Tab to show a tooltip. Press Escape to dismiss it.',
    '悬停或按 Tab 显示提示，按 Escape 关闭。',
  ],
  [
    'controls',
    'Inputs & menus',
    '输入与菜单',
    'Try hover, click, Tab and arrow keys.',
    '悬停、点击或使用 Tab 和方向键对照控件状态。',
  ],
  [
    'folders',
    'Folders & drag',
    '文件夹与拖拽',
    'Try editing or picking a destination for Forest. Only local examples change.',
    '试用原位编辑或为 Forest 选择目标。操作只更改本地示例。',
  ],
  [
    'uploads',
    'Upload review',
    '上传确认',
    'Add or drop local files. Confirming closes the example without uploading.',
    '可以继续选择或拖入文件。确认仅关闭示例，不会上传。',
  ],
  [
    'layout',
    'Layout',
    '页面布局',
    'Compare the two navigation contexts at full or mobile width.',
    '在自适应和移动宽度下对照两种上下文导航。',
  ],
]

export default function Gallery() {
  const preferences = usePreferences('lab')
  const { locale, theme } = preferences
  const zh = locale === 'zh'
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    document.title = 'Workspace UI Gallery · GoFurry'
    const change = () => {
      setHash(location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  const selected = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [hash, locale])
  const sample = new URLSearchParams(location.search).get('sample')
  if (sample) return <SampleShell gallery={sample === 'gallery'} preferences={preferences} />
  const route = hash.split('?')[0]
  if (route === '#colors' || route === '#density' || route === '#color-lab') return <Lab hash={hash} />
  const current = sections.find(row => '#' + row[0] === hash) ?? sections[0]
  const key = current[0]
  return (
    <>
      <header className={styles.top} data-workspace-header="">
        <a href="#palette">
          <img src={symbol} alt="" />
          <strong>Workspace</strong> UI Gallery
        </a>
        <Preferences {...preferences} />
      </header>
      <div className={styles.layout}>
        <nav className={styles.index} aria-label="UI Gallery">
          <div>
            <h2>{zh ? '设计实验' : 'Design lab'}</h2>
            {experiments.map(([id, en, cn]) => (
              <a href={'#' + id} key={id}>
                {zh ? cn : en}
              </a>
            ))}
          </div>
          {[sections.slice(0, 5), sections.slice(5)].map((group, i) => (
            <div key={i}>
              <h2>{i ? (zh ? '组件' : 'Components') : zh ? '正式版基础' : 'Production foundations'}</h2>
              {group.map(([id, en, cn]) => (
                <a
                  ref={key === id ? selected : undefined}
                  key={id}
                  href={'#' + id}
                  aria-current={key === id ? 'page' : undefined}
                >
                  {zh ? cn : en}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <main className={styles.content}>
          <PageHeader>{current[zh ? 2 : 1]}</PageHeader>
          <p>{current[zh ? 4 : 3]}</p>
          {key === 'actions' ? (
            <Actions locale={locale} />
          ) : key === 'navigation' ? (
            <Navigation preferences={preferences} />
          ) : key === 'identity' ? (
            <Identity preferences={preferences} />
          ) : key === 'preferences' ? (
            <PreferenceSamples preferences={preferences} />
          ) : key === 'feedback' ? (
            <Feedback locale={locale} />
          ) : key === 'controls' ? (
            <Controls locale={locale} />
          ) : key === 'folders' ? (
            <FolderSamples locale={locale} />
          ) : key === 'uploads' ? (
            <UploadSamples locale={locale} />
          ) : key === 'layout' ? (
            <Layout preferences={preferences} />
          ) : (
            <Foundations section={key} locale={locale} theme={theme} />
          )}
        </main>
      </div>
    </>
  )
}
