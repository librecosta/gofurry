import { useState } from 'react'
import { Menu } from '@base-ui/react/menu'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { Button, IconButton } from '../ui/actions/Actions'
import { ButtonGroup } from '../ui/actions/ButtonGroup'
import { SplitButton } from '../ui/actions/SplitButton'
import { Card, CardHeader, CardFooter } from '../ui/components/Card'
import { Divider } from '../ui/components/Layout'
import { photos } from './previews/photos'
import overlay from './Behaviors.module.scss'
import styles from './Containers.module.scss'

type Demo = { zh: boolean; report: (name: string) => void }

function More({ zh, report, name }: Demo & { name: string }) {
  const label = zh ? name + '的更多操作' : 'More actions for ' + name
  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <IconButton aria-label={label}>
            <DotsThreeIcon />
          </IconButton>
        }
      />
      <Menu.Portal data-workspace-design="">
        <Menu.Positioner align="end" sideOffset={6} className={overlay.positioner}>
          <Menu.Popup aria-label={label} data-surface="elevated" className={overlay.menu}>
            {(zh ? ['查看属性', '查看位置'] : ['Show properties', 'Show location']).map(item => (
              <Menu.Item className={overlay.item} key={item} onClick={() => report(item + ' · ' + name)}>
                {item}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function Comparison({ zh, report }: Demo) {
  const title = zh ? '海边与岛屿' : 'Coasts and islands'
  const [expanded, setExpanded] = useState(false)
  const path = zh ? '旅行摄影 / 北海道 · Hokkaido / ' : 'Travel photography / 北海道 · Hokkaido / '
  const view = expanded ? (zh ? '收起' : 'Less') : zh ? '查看' : 'View'
  const manage = zh ? '管理' : 'Manage'
  return (
    <div className={styles.trio}>
      {(['subtle', 'surface', 'canvas'] as const).map((surface, i) => (
        <section key={surface}>
          <h2 className={styles.label}>{['A · Subtle', 'B · Surface', 'C · Hairline Outline'][i]}</h2>
          <Card data-surface={surface} className={surface === 'canvas' ? styles.hairline : undefined}>
            <CardHeader
              title={expanded ? path + title : title}
              description={zh ? '24 张图片' : '24 images'}
              icon={<FolderIcon />}
              actions={<More zh={zh} report={report} name={title} />}
            />
            <div className={styles.strip}>
              {[5, 10, 11].map(idx => (
                <img key={idx} src={photos[idx].src} alt="" />
              ))}
            </div>
            <CardFooter
              actions={
                <>
                  <Button variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                    {view}
                  </Button>
                  <Button onClick={() => report(manage + ' · ' + title)}>{manage}</Button>
                </>
              }
            >
              {expanded ? '2026-12-26 10:42 · 36.18 MB' : '36.18 MB'}
            </CardFooter>
          </Card>
        </section>
      ))}
    </div>
  )
}

function Resources({ zh, report }: Demo) {
  const [opened, open] = useState(false)
  const [selected, select] = useState(false)
  const [index, change] = useState(0)
  const [details, show] = useState(false)
  const folder = zh
    ? '自然风景与旅行摄影 · Hokkaido Winter Archive'
    : 'Nature and travel photography · 北海道冬季影像集'
  const image = [photos[1], photos[12], photos[7]][index]
  const manage = zh ? '管理存储' : 'Manage storage'
  const contents = zh ? '文件夹内容' : 'Folder contents'
  const selectLabel = zh ? '选择图片' : 'Select image'
  return (
    <div className={styles.resources}>
      <div className={styles.stack}>
        <Card padding="none" className={styles.resource}>
          <button
            type="button"
            className={styles.target}
            aria-expanded={opened}
            onClick={() => open(!opened)}
          >
            <FolderIcon />
            <span>
              <strong>{folder}</strong>
              <span className={styles.meta}>{zh ? '3 张图片' : '3 images'}</span>
            </span>
          </button>
          <More zh={zh} report={report} name={folder} />
        </Card>
        {opened && (
          <div className={styles.strip} role="group" aria-label={contents}>
            {[7, 9, 14].map(idx => (
              <img key={idx} src={photos[idx].src} alt={photos[idx].name} />
            ))}
          </div>
        )}
        <Card padding="none">
          <button
            type="button"
            className={styles.target}
            aria-pressed={selected}
            onClick={() => select(!selected)}
            aria-label={selectLabel + ' · Summit.webp'}
          >
            <img src={photos[0].src} alt="" />
            <span>
              <strong>Summit.webp</strong>
              <span className={styles.meta}>{selected ? (zh ? '已选择' : 'Selected') : '480 × 270 px'}</span>
            </span>
            {selected && <CheckIcon />}
          </button>
        </Card>
      </div>
      <Card>
        <CardHeader
          title={zh ? '存储容量' : 'Storage'}
          description={zh ? '已使用 36.18 MB，共 100 MB' : '36.18 MB of 100 MB used'}
        />
        <div
          role="meter"
          aria-label={zh ? '存储用量' : 'Storage usage'}
          aria-valuenow={36.18}
          aria-valuetext="36.18 MB / 100 MB"
          className={styles.meter}
        >
          <span />
        </div>
        <CardFooter divider actions={<Button onClick={() => report(manage)}>{manage}</Button>}>
          {zh ? '剩余 63.82 MB' : '63.82 MB available'}
        </CardFooter>
      </Card>
      <Card data-surface="surface">
        <CardHeader
          title={zh ? '图片信息' : 'Image info'}
          actions={
            <Button variant="outline" aria-pressed={details} onClick={() => show(!details)}>
              {zh ? '详情' : 'Details'}
            </Button>
          }
        />
        <div className={styles.file}>
          <img src={image.src} alt="" />
          <div>
            <strong>{image.name}.webp</strong>
            <div className={styles.meta}>
              {image.width} × {image.height} px · {[128, 164, 97][index]} KB
            </div>
            {details && <div className={styles.meta}>WebP · sRGB · 2026-12-26</div>}
          </div>
        </div>
        <CardFooter
          actions={
            <ButtonGroup variant="secondary" aria-label={zh ? '图片浏览' : 'Image browsing'}>
              <IconButton
                aria-label={zh ? '上一张' : 'Previous'}
                disabled={index === 0}
                onClick={() => change(index - 1)}
              >
                <ArrowLeftIcon />
              </IconButton>
              <IconButton
                aria-label={zh ? '下一张' : 'Next'}
                disabled={index === 2}
                onClick={() => change(index + 1)}
              >
                <ArrowRightIcon />
              </IconButton>
            </ButtonGroup>
          }
        >
          {index + 1} / 3
        </CardFooter>
      </Card>
    </div>
  )
}

function Covers({ zh, report }: Demo) {
  const view = zh ? '查看分组' : 'View collection'
  return (
    <div className={styles.covers}>
      <Card padding="none" data-surface="surface">
        <img className={styles.cover} src={photos[15].src} alt={zh ? '日落时的松林' : 'Pines at sunset'} />
        <CardHeader
          title={zh ? '暮色山林' : 'Forest at dusk'}
          description={zh ? '壁纸池示例 · 16 张图片' : 'Wallpaper sample · 16 images'}
          actions={
            <SplitButton
              menuLabel={zh ? '更多查看方式' : 'More views'}
              onClick={() => report(view)}
              menu={(zh ? ['查看封面', '分组信息'] : ['View cover', 'Collection info']).map(name => (
                <Menu.Item key={name} onClick={() => report(name)}>
                  {name}
                </Menu.Item>
              ))}
            >
              {view}
            </SplitButton>
          }
        />
      </Card>
      <Card padding="none">
        <img
          className={styles.cover}
          src={photos[2].src}
          alt={zh ? '月光下的针叶林' : 'Moonlit evergreen forest'}
        />
        <CardHeader
          title={zh ? '月升时分 · Moonrise' : 'Moonrise · 月升时分'}
          description={zh ? '自然插画 / 夜景系列' : 'Nature illustration / Night series'}
        />
      </Card>
    </div>
  )
}

function Lists({ zh }: { zh: boolean }) {
  const labels = zh ? ['留白', '分隔线', 'Subtle', '极弱描边'] : ['Spacing', 'Divider', 'Subtle', 'Hairline']
  return (
    <div className={styles.lists}>
      {labels.map((label, i) => (
        <section key={label}>
          <h3 className={styles.label}>{label}</h3>
          <ul>
            {[5, 12, 4].map((idx, j) => {
              const file = photos[idx]
              const item = (
                <div className={styles.file}>
                  <img src={file.src} alt="" />
                  <div>
                    <strong>{file.name}.webp</strong>
                    <div className={styles.meta}>
                      {file.width} × {file.height} px
                    </div>
                  </div>
                </div>
              )
              return (
                <li key={idx}>
                  {i === 1 && j > 0 && <Divider decorative />}
                  {i < 2 ? (
                    <div className={styles.plain}>{item}</div>
                  ) : (
                    <Card
                      size="sm"
                      data-surface={i === 2 ? 'subtle' : 'canvas'}
                      className={i === 3 ? styles.hairline : undefined}
                    >
                      {item}
                    </Card>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function CardSamples({ zh }: { zh: boolean }) {
  const [last, report] = useState('')
  const demo = { zh, report }
  return (
    <article className={styles.page}>
      <div className={styles.inline}>
        <h1>Card</h1>
        <output>
          {last || (zh ? '点击“查看”可同时展开三组长标题。' : 'Choose View to expand all three titles.')}
        </output>
      </div>
      <Comparison {...demo} />
      <h2>{zh ? '资源与操作' : 'Resources and actions'}</h2>
      <Resources {...demo} />
      <h2>{zh ? '无内边距封面' : 'Full-width covers'}</h2>
      <Covers {...demo} />
      <h2>{zh ? '容器尺寸' : 'Card sizes'}</h2>
      <div className={styles.trio}>
        {(['sm', 'md', 'lg'] as const).map((size, i) => (
          <section key={size}>
            <h3 className={styles.label}>
              {size.toUpperCase()} · {[8, 12, 16][i]} px / {[6, 8, 12][i]} px
            </h3>
            <Card size={size}>
              <CardHeader
                as="h4"
                icon={<FolderIcon />}
                title={zh ? '自然风景' : 'Landscapes'}
                description={zh ? '48 张图片' : '48 images'}
              />
            </Card>
          </section>
        ))}
      </div>
      <h2>{zh ? '连续列表' : 'Consecutive items'}</h2>
      <Lists zh={zh} />
    </article>
  )
}
