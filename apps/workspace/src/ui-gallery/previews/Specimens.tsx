import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { FunnelSimpleIcon } from '@phosphor-icons/react/dist/csr/FunnelSimple'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { GearIcon } from '@phosphor-icons/react/dist/csr/Gear'
import { useTokens } from '../Tokens'
import { longName } from './specimenData'
import styles from './Specimens.module.scss'

const samples = {
  'title-lg': '私人图库 · Private Gallery',
  'title-md': '全部图片 · All images',
  'title-sm': '2026 冬季旅行 · Hokkaido',
  body: '自然风景与旅行摄影 · Nature and travel photography',
  label: '已选择 12 张图片 · 12 images selected',
  control: '上传图片 · Upload images',
  navigation: '新建文件夹 · New folder',
  caption: '你的图片仅对自己可见 · Only you can see your images',
  code: 'UID 92421325   #89ab3e40',
}

function Line() {
  return (
    <>
      <span data-script="zh">自然风景与旅行摄影</span>
      <span data-script="en">Nature and travel photography</span>
    </>
  )
}

export function TypeSpecimen({ zh }: { zh: boolean }) {
  const token = useTokens()
  return (
    <article className={styles.page}>
      <header>
        <h1>{zh ? '文字排版' : 'Typography'}</h1>
        <p>
          Inter Variable · Noto Sans SC Variable ·{' '}
          {zh ? '技术标识使用系统等宽字体' : 'System monospace for technical identifiers'}
        </p>
      </header>
      <section>
        <div className={styles.header}>
          <span>Role</span>
          <span>{zh ? '字号 / 行高 · 字重' : 'Size / leading · weight'}</span>
          <span>{zh ? '实际样例' : 'Specimen'}</span>
        </div>
        {Object.entries(samples).map(([name, text]) => {
          const [weight, metrics] = token('font-' + name).split(/\s+/)
          return (
            <div key={name} className={styles.row}>
              <code>{name}</code>
              <span>
                {metrics} · {weight}
              </span>
              <span data-role={name} style={{ font: 'var(--font-' + name + ')' }}>
                {text}
              </span>
            </div>
          )
        })}
      </section>
      <section data-specimen="weights">
        <h2>{zh ? '字重对照' : 'Weights'} · 14 px</h2>
        {[400, 450, 500, 600].map((weight, i) => (
          <div key={weight} className={styles.line} data-weight={weight}>
            <code>
              {weight} · {['Regular', 'Intermediate', 'Medium', 'Semibold'][i]}
            </code>
            <div style={{ fontSize: 14, fontWeight: weight }}>
              <Line />
            </div>
          </div>
        ))}
      </section>
      <section data-specimen="sizes">
        <h2>{zh ? '字号对照' : 'Sizes'} · Regular</h2>
        {[12, 13, 14, 16].map(size => (
          <div key={size} className={styles.line} data-size={size}>
            <code>{size} px</code>
            <div style={{ fontSize: size, fontWeight: 400 }}>
              <Line />
            </div>
          </div>
        ))}
      </section>
      <section data-specimen="data">
        <h2>{zh ? '混排与数据' : 'Mixed scripts & numbers'}</h2>
        <div className={styles.mixed}>
          <div>
            <h3>Faolan Grey 的私人图库</h3>
            <p>Character References / 兽设参考</p>
            <div style={{ font: 'var(--font-navigation)' }}>全部图片　新建文件夹　管理标签</div>
            <small>Workspace UI Gallery</small>
          </div>
          <div>
            <div className={styles.stats}>
              <span>36.18 MB / 100 MB</span>
              <span>2,048 × 1,536</span>
              <span>2026-12-26 10:42</span>
              <span>1,248 images</span>
              <span>67.32%</span>
            </div>
            <code data-mono="">UID 92421325 · SHA-256 89ab3e40…ce2b</code>
          </div>
        </div>
        <div className={styles.filename}>{longName}</div>
      </section>
    </article>
  )
}

const glyphs = [
  FolderIcon,
  ImageIcon,
  UploadSimpleIcon,
  MagnifyingGlassIcon,
  FunnelSimpleIcon,
  PlusIcon,
  TrashIcon,
  DotsThreeIcon,
  CaretRightIcon,
  GearIcon,
]
export function Scale({ zh, iconsOnly }: { zh: boolean; iconsOnly: boolean }) {
  const token = useTokens()
  const steps = (key: string) =>
    token(key + '-steps')
      .split(' ')
      .filter(Boolean)
      .map(Number)
  const spacing = steps('spacing')
  const icons = steps('icon')
  const radius = ['xs', 'sm', 'md', 'lg', 'full']

  return (
    <article className={styles.page}>
      {!iconsOnly ? (
        <>
          <header>
            <h1>{zh ? '间距与尺寸' : 'Spacing & sizing'}</h1>
            <p>
              {zh
                ? '桌面使用 Compact 密度，默认控件为 MD。'
                : 'Compact desktop density with MD as the default control size.'}
            </p>
          </header>
          <section>
            <h2>{zh ? '间距' : 'Spacing'}</h2>
            <div className={styles.spacing}>
              {spacing.map(n => (
                <div key={n}>
                  <span style={{ width: n }} />
                  <code>{n}</code>
                </div>
              ))}
            </div>
          </section>
          <section>
            <h2>{zh ? '控件高度、字号与图标' : 'Control height, type and icon'}</h2>
            {['xs', 'sm', 'md', 'lg', 'xl'].map(k => {
              const size = 'control-' + k
              const icon = token(size + '-icon')
              return (
                <div key={k} className={styles.row}>
                  <code>
                    {k.toUpperCase()} {k === 'md' && (zh ? '· 默认' : '· Default')}
                  </code>
                  <span>
                    {token(size)} / {token(size + '-font')} / {icon}
                  </span>
                  <div
                    className={styles.control}
                    style={{ height: token(size), fontSize: token(size + '-font') }}
                  >
                    <FolderIcon style={{ width: icon, height: icon }} />
                    {zh ? '新建文件夹' : 'New folder'}
                  </div>
                </div>
              )
            })}
          </section>
          <section>
            <h2>{zh ? '布局' : 'Layout'}</h2>
            <div className={styles.values}>
              {[
                'control-padding',
                'icon-gap',
                'action-gap',
                'nav-gap',
                'section-gap',
                'page-padding',
                'dialog-padding',
                'field-gap',
                'list-row-height',
                'menu-item-height',
                'header-height',
                'sidebar-width',
                'sidebar-collapsed',
                'sidebar-footer',
                'shell-rule',
              ].map(k => (
                <div key={k}>
                  <code>{k}</code>
                  <span>{token(k)}</span>
                </div>
              ))}
            </div>
          </section>
          <section>
            <h2>{zh ? '圆角' : 'Radius'}</h2>
            <div className={styles.radius}>
              {radius.map((key, i) => (
                <div key={key}>
                  <span style={{ borderRadius: 'var(--radius-' + key + ')' }} />
                  <code>
                    {key.toUpperCase()} · {token('radius-' + key)}
                  </code>
                  <small>
                    {
                      (zh
                        ? ['标签', '控件', '菜单', '弹窗', '头像']
                        : ['Tag', 'Control', 'Menu', 'Dialog', 'Avatar'])[i]
                    }
                  </small>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : (
        <section>
          <h1>{zh ? '图标' : 'Icons'} · Phosphor Regular</h1>
          {icons.map(n => (
            <div key={n} className={styles.glyphs}>
              <code>{n} px</code>
              <div>
                {glyphs.map((Icon, i) => (
                  <Icon key={i} style={{ width: n, height: n }} />
                ))}
              </div>
              <span>
                <FolderIcon style={{ width: n, height: n }} />
                {zh ? '新建文件夹' : 'New folder'}
              </span>
            </div>
          ))}
        </section>
      )}
    </article>
  )
}
