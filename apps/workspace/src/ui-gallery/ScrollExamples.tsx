import { useRef, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { MinusIcon } from '@phosphor-icons/react/dist/csr/Minus'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { ScrollArea } from '../ui/components/ScrollArea'
import { photos } from './previews/photos'
import { directories } from './previews/specimenData'
import pop from './Behaviors.module.scss'
import styles from './ScrollExamples.module.scss'

export function ScrollExamples({ zh }: { zh: boolean }) {
  const [count, set] = useState(24)
  const [surface, choose] = useState('canvas')
  const viewport = useRef<HTMLDivElement>(null)
  const folders = directories(zh)
  const files = Array.from({ length: 32 }, (_, i) => (
    <div className={styles.file} key={i}>
      <img src={photos[i % photos.length].src} alt="" />
      <span>
        {i + 1} · {photos[i % photos.length].name}.
        {photos[i % photos.length].src.endsWith('.jpg') ? 'jpg' : 'webp'}
      </span>
      <span>{(((i * 37) % 12) + 0.26).toFixed(2)} MB</span>
    </div>
  ))
  const grid = (
    <div className={styles.grid}>
      {photos.map(p => (
        <img src={p.src} alt={p.name} key={p.name} />
      ))}
    </div>
  )
  const title = zh ? '滚动区域' : 'ScrollArea'
  const folder = zh ? '侧栏与目录树' : 'Sidebar & folder tree'
  const uploads = zh ? '上传文件列表' : 'Upload list'
  const horizontal = zh ? '横向滚动' : 'Horizontal'
  const both = zh ? '双向滚动' : 'Both axes'
  const menu = zh ? '长菜单' : 'Long menu'
  const small = zh ? '无溢出' : 'No overflow'
  const sample = zh ? '动态列表' : 'Dynamic list'
  return (
    <article className={styles.page}>
      <h1>{title}</h1>
      <p>
        {zh
          ? '原生滚动。拖动滑块或点按轨道，也可以聚焦滚动区使用方向键和翻页键。'
          : 'Drag a thumb, click a track or focus a region to scroll with the keyboard.'}
      </p>
      <div className={styles.tools}>
        {['canvas', 'shell', 'surface', 'elevated'].map(s => (
          <button key={s} aria-pressed={surface === s} onClick={() => choose(s)}>
            {s}
          </button>
        ))}
        <Dialog.Root>
          <Dialog.Trigger className="lab-primary">{zh ? '滚动弹窗' : 'Open scrolling dialog'}</Dialog.Trigger>
          <Dialog.Portal data-workspace-design="" data-gallery-preview="">
            <Dialog.Backdrop className={pop.backdrop} />
            <Dialog.Popup className={pop.dialog}>
              <Dialog.Title>{uploads}</Dialog.Title>
              <Dialog.Description>
                {zh ? '32 个本地样例，仅供预览。' : '32 local sample entries.'}
              </Dialog.Description>
              <ScrollArea label={uploads} className={styles.modal}>
                {files}
              </ScrollArea>
              <footer>
                <Dialog.Close>
                  <XIcon />
                  {zh ? '关闭' : 'Close'}
                </Dialog.Close>
              </footer>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
        <span className={styles.note}>
          {zh ? '滑块 6 → 8 px · 命中区 12 px' : 'Thumb 6 → 8 px · Target 12 px'}
        </span>
      </div>
      <div
        className={styles.samples}
        style={{ '--sample-background': 'var(--' + surface + ')' } as React.CSSProperties}
      >
        <section>
          <h3>{folder}</h3>
          <ScrollArea className={styles.area} label={folder}>
            <div className={styles.tree}>
              {folders.map(([name, level]) => (
                <div key={name} style={{ paddingLeft: level * 16 }}>
                  <FolderIcon />
                  <bdi title={name}>{name}</bdi>
                </div>
              ))}
            </div>
          </ScrollArea>
        </section>
        <section>
          <h3>{uploads}</h3>
          <ScrollArea className={styles.area} label={uploads}>
            {files}
          </ScrollArea>
        </section>
        <section>
          <h3>{zh ? '图片网格' : 'Image grid'}</h3>
          <ScrollArea className={styles.area} label={zh ? '图片网格' : 'Image grid'}>
            {grid}
          </ScrollArea>
        </section>
        <section className={styles.wide}>
          <h3>{horizontal}</h3>
          <ScrollArea axis="horizontal" label={horizontal} className={styles.strip}>
            <div>
              {photos.map(p => (
                <img key={p.name} src={p.src} alt={p.name} />
              ))}
            </div>
          </ScrollArea>
        </section>
        <section>
          <h3>{both}</h3>
          <ScrollArea axis="both" label={both} className={styles.area}>
            <div className={styles.large}>{grid}</div>
          </ScrollArea>
        </section>
        <section>
          <h3>{menu}</h3>
          <ScrollArea label={menu} className={styles.area}>
            <div className={styles.menu}>
              {folders.map(([name]) => (
                <button key={name}>
                  <FolderIcon />
                  <bdi>{name}</bdi>
                  <CaretDownIcon />
                </button>
              ))}
            </div>
          </ScrollArea>
        </section>
        <section>
          <h3>{small}</h3>
          <ScrollArea className={styles.area} label={small}>
            {files.slice(0, 2)}
          </ScrollArea>
        </section>
        <section className={styles.wide}>
          <h3>
            {sample} · {count}
          </h3>
          <div className={styles.tools}>
            <button onClick={() => set(n => n + 8)}>
              <PlusIcon />
              {zh ? '增加' : 'Add'}
            </button>
            <button onClick={() => set(n => Math.max(0, n - 8))}>
              <MinusIcon />
              {zh ? '删除' : 'Remove'}
            </button>
            <button onClick={() => viewport.current?.scrollTo({ top: 0 })}>{zh ? '回到顶部' : 'Top'}</button>
            <button
              onClick={() =>
                viewport.current?.querySelector('li:last-child')?.scrollIntoView({ block: 'nearest' })
              }
            >
              {zh ? '定位末行' : 'Last row'}
            </button>
          </div>
          <ScrollArea ref={viewport} label={sample} className={styles.area}>
            <ol>
              {Array.from({ length: count }, (_, i) => (
                <li key={i}>{folders[i % folders.length][0]}</li>
              ))}
            </ol>
          </ScrollArea>
        </section>
      </div>
    </article>
  )
}
