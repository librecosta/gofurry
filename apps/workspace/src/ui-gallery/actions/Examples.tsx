import { useEffect, useRef, useState } from 'react'
import { Menu } from '@base-ui/react/menu'
import { Dialog } from '@base-ui/react/dialog'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { FunnelSimpleIcon } from '@phosphor-icons/react/dist/csr/FunnelSimple'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { ArrowUpIcon } from '@phosphor-icons/react/dist/csr/ArrowUp'
import { GearIcon } from '@phosphor-icons/react/dist/csr/Gear'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { CheckSquareIcon } from '@phosphor-icons/react/dist/csr/CheckSquare'
import { Button, IconButton } from '../../ui/actions/Actions'
import overlay from '../Behaviors.module.scss'
import styles from './Samples.module.scss'

type Props = { zh: boolean }

function Toggles({ zh }: Props) {
  const [active, setActive] = useState(false)
  const [selected, setSelected] = useState(true)
  return (
    <>
      <Button
        aria-pressed={active}
        variant="ghost"
        onClick={() => setActive(!active)}
        icon={<CheckSquareIcon />}
      >
        {zh ? '选择图片' : 'Select images'}
      </Button>
      <IconButton
        aria-label={zh ? '筛选' : 'Filter'}
        aria-pressed={selected}
        onClick={() => setSelected(!selected)}
      >
        <FunnelSimpleIcon />
      </IconButton>
      <Menu.Root>
        <Menu.Trigger
          render={
            <Button variant="outline" trailingIcon={<CaretDownIcon />}>
              {zh ? '排序' : 'Sort'}
            </Button>
          }
        />
        <Menu.Portal data-workspace-design="">
          <Menu.Positioner align="start" sideOffset={6} className={overlay.positioner}>
            <Menu.Popup data-action-surface="elevated" className={overlay.menu}>
              {(zh ? ['添加时间', '名称', '文件大小'] : ['Date added', 'Name', 'File size']).map(v => (
                <Menu.Item className={overlay.item} key={v}>
                  {v}
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </>
  )
}

export function LiveActions({ zh }: Props) {
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState(false)
  const [result, setResult] = useState('')
  const [count, setCount] = useState(0)
  const save = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!busy) return
    const timer = window.setTimeout(() => {
      setResult(
        fail ? (zh ? '模拟失败，可重试' : 'Simulated failure. Try again.') : zh ? '已完成' : 'Complete',
      )
      setBusy(false)
    }, 1400)
    return () => clearTimeout(timer)
  }, [busy, fail, zh])
  return (
    <form
      className={styles.play}
      onSubmit={event => {
        event.preventDefault()
        setBusy(true)
        setResult('')
        setCount(n => n + 1)
      }}
      onReset={() => {
        setResult('')
        setCount(0)
        setFail(false)
        save.current?.focus()
      }}
    >
      <div className={styles.row}>
        <Button ref={save} type="submit" loading={busy} variant="primary">
          {zh ? '保存' : 'Save'}
        </Button>
        <Button type="submit" loading={busy} icon={<UploadSimpleIcon />}>
          {zh ? '上传（12）' : 'Upload (12)'}
        </Button>
        <Button type="submit" loading={busy} trailingIcon={<CaretDownIcon />} variant="outline">
          {zh ? '移动到' : 'Move to'}
        </Button>
        <IconButton type="submit" loading={busy} tone="danger" aria-label={zh ? '移除' : 'Remove'}>
          <TrashIcon />
        </IconButton>
        <Button disabled>{zh ? '不可用' : 'Unavailable'}</Button>
        <Button variant="ghost" disabled={busy} type="reset">
          {zh ? '重置' : 'Reset'}
        </Button>
      </div>
      <div className={styles.row}>
        <label>
          <input type="checkbox" checked={fail} disabled={busy} onChange={e => setFail(e.target.checked)} />
          {zh ? '模拟失败' : 'Simulate failure'}
        </label>
        <output>
          {zh ? '本地提交' : 'Local submissions'} · {count}　{busy ? (zh ? '加载中' : 'Loading') : result}
        </output>
      </div>
      <div className={styles.row}>
        <Toggles zh={zh} />
      </div>
    </form>
  )
}

function Footer({ zh }: Props) {
  return (
    <div className={styles.row}>
      <Button variant="ghost">{zh ? '取消' : 'Cancel'}</Button>
      <Button variant="outline">{zh ? '取消' : 'Cancel'}</Button>
      <Button>{zh ? '另存为' : 'Save as'}</Button>
      <Button variant="primary">{zh ? '确认' : 'Confirm'}</Button>
    </div>
  )
}

export function ActionPatterns({ zh }: Props) {
  const more = (
    <IconButton aria-label={zh ? '更多' : 'More'}>
      <DotsThreeIcon />
    </IconButton>
  )
  return (
    <>
      <h1>{zh ? '操作组合' : 'Action patterns'}</h1>
      <p>
        {zh
          ? '使用本地示例内容。可打开确认弹窗和排序菜单。'
          : 'Local examples. Open the confirmation dialog or the sort menu to try the triggers.'}
      </p>
      <h2>{zh ? '页面操作' : 'Page actions'}</h2>
      <div className={styles.row}>
        <Button variant="primary" icon={<UploadSimpleIcon />}>
          {zh ? '上传图片' : 'Upload images'}
        </Button>
        <Button icon={<PlusIcon />}>{zh ? '新建文件夹' : 'New folder'}</Button>
        {more}
      </div>
      <h2>{zh ? '密集工具栏' : 'Dense toolbar'}</h2>
      <div className={styles.row}>
        <label className={styles.search}>
          <MagnifyingGlassIcon />
          <input
            type="search"
            aria-label={zh ? '搜索' : 'Search'}
            placeholder={zh ? '搜索图片' : 'Search images'}
          />
        </label>
        <Button variant="outline" icon={<FunnelSimpleIcon />}>
          {zh ? '筛选' : 'Filter'}
        </Button>
        <Button variant="outline" icon={<ArrowUpIcon />}>
          {zh ? '排序' : 'Sort'}
        </Button>
        <Button variant="ghost" icon={<TagIcon />}>
          {zh ? '管理标签' : 'Manage tags'}
        </Button>
        <Button>{zh ? '选择图片' : 'Select images'}</Button>
        {more}
      </div>
      <div className={styles.examples}>
        <section className={styles.outlined} data-action-surface="canvas">
          <h3>{zh ? '自然风景与旅行摄影' : 'Nature and travel photography'}</h3>
          <p>{zh ? '12 张图片 · 2026 冬季旅行' : '12 images · Winter 2026'}</p>
          <div className={styles.row}>
            <Button icon={<FolderIcon />}>{zh ? '打开文件夹' : 'Open folder'}</Button>
            {more}
          </div>
        </section>
        <section data-action-surface="surface">
          <h3>{zh ? '存储容量' : 'Storage'}</h3>
          <p>36.18 MB / 100 MB</p>
          <div className={styles.row}>
            <Button variant="outline">{zh ? '查看详情' : 'Details'}</Button>
            <Button>{zh ? '管理图片' : 'Manage images'}</Button>
            <IconButton aria-label={zh ? '设置' : 'Settings'}>
              <GearIcon />
            </IconButton>
          </div>
        </section>
        <section data-action-surface="elevated" className={styles.outlined}>
          <h3>{zh ? '弹窗操作' : 'Dialog actions'}</h3>
          <Footer zh={zh} />
        </section>
        <section>
          <h3>{zh ? '危险操作' : 'Destructive actions'}</h3>
          <div className={styles.row}>
            <Button tone="danger" icon={<TrashIcon />}>
              {zh ? '删除图片' : 'Delete image'}
            </Button>
            <Dialog.Root>
              <Dialog.Trigger
                render={
                  <Button variant="primary" tone="danger">
                    {zh ? '永久删除' : 'Delete permanently'}
                  </Button>
                }
              />
              <Dialog.Portal data-workspace-design="">
                <Dialog.Backdrop className={overlay.backdrop} />
                <Dialog.Popup data-action-surface="elevated" className={overlay.dialog}>
                  <Dialog.Title>{zh ? '确认永久删除？' : 'Delete permanently?'}</Dialog.Title>
                  <Dialog.Description>
                    {zh ? '本地示例，不会删除任何文件。' : 'Local example. No files will be deleted.'}
                  </Dialog.Description>
                  <footer className={styles.row}>
                    <Dialog.Close render={<Button>{zh ? '取消' : 'Cancel'}</Button>} />
                    <Dialog.Close
                      render={
                        <Button variant="primary" tone="danger">
                          {zh ? '确认删除' : 'Confirm deletion'}
                        </Button>
                      }
                    />
                  </footer>
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
            <Button variant="outline" tone="danger">
              {zh ? '清空' : 'Clear'}
            </Button>
            <IconButton tone="danger" aria-label={zh ? '移除' : 'Remove'}>
              <XIcon />
            </IconButton>
          </div>
        </section>
      </div>
      <h2>{zh ? '文件列表' : 'File list'}</h2>
      {['2026 冬季旅行 · Hokkaido.jpg', 'Character References.webp'].map((name, i) => (
        <div key={name} className={styles.file}>
          <span>{name}</span>
          <code>{i ? '924 KB' : '2.46 MB'}</code>
          <IconButton size="sm" aria-label={zh ? '重命名' : 'Rename'}>
            <PencilSimpleIcon />
          </IconButton>
          {more}
          <IconButton size="sm" tone="danger" aria-label={zh ? '移除文件' : 'Remove file'}>
            <TrashIcon />
          </IconButton>
        </div>
      ))}
      <h2>{zh ? '选中与展开' : 'Selection and expansion'}</h2>
      <div className={styles.row}>
        <Toggles zh={zh} />
      </div>
    </>
  )
}
