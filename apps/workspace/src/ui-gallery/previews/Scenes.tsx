import { useLayoutEffect, useRef } from 'react'
import { UserIcon } from '@phosphor-icons/react/dist/csr/User'
import { GearIcon } from '@phosphor-icons/react/dist/csr/Gear'
import { SignOutIcon } from '@phosphor-icons/react/dist/csr/SignOut'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { ArrowBendUpRightIcon } from '@phosphor-icons/react/dist/csr/ArrowBendUpRight'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { WarningIcon } from '@phosphor-icons/react/dist/csr/Warning'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import type { Demo } from './Patterns'
import { Divider } from '../../ui/components/Layout'
import { Avatar } from '../../ui/components/Identity'
import { photos } from './photos'
import styles from './Scenes.module.scss'

function SampleMenu({
  demo,
  account = false,
  plain = false,
}: {
  demo: Demo
  account?: boolean
  plain?: boolean
}) {
  const { zh, show } = demo
  const actions = account
    ? zh
      ? ['个人中心', '偏好设置', '退出登录']
      : ['Profile', 'Preferences', 'Sign out']
    : zh
      ? ['重命名', '移动到…', '删除']
      : ['Rename', 'Move to…', 'Delete']
  const icons = account
    ? [UserIcon, GearIcon, SignOutIcon]
    : [PencilSimpleIcon, ArrowBendUpRightIcon, TrashIcon]
  return (
    <div className={styles.menu} data-sample-menu="">
      {account && (
        <>
          <div className={styles.account}>
            <Avatar src={photos[1].src} />
            <div>
              Faolan Grey<code>UID 92421325</code>
            </div>
          </div>
          <Divider />
        </>
      )}
      {actions.map((text, i) => {
        const Icon = icons[i]
        return (
          <div key={text}>
            {i === 2 && !account && <Divider />}
            <button
              data-hover={i === 1}
              data-danger={!account && i === 2}
              onClick={() => show(account || i === 2 ? null : 'dialog')}
            >
              {!plain && <Icon />}
              {text}
            </button>
          </div>
        )
      })}
    </div>
  )
}

function Picker({ zh, treeOpen: expanded, setTreeOpen: expand, target, pick }: Demo) {
  const rows = [
    zh ? '根目录' : 'Root',
    'Photography',
    '2026 冬季旅行 · Hokkaido',
    zh ? '自然风景与旅行摄影' : 'Nature and travel photography',
    'Artwork',
    'References',
  ]
  return (
    <div className={styles.tree}>
      {rows.map((name, i) =>
        !expanded && (i === 2 || i === 3) ? null : (
          <div
            key={i}
            data-selected={i === target}
            style={{ paddingInlineStart: [0, 12, 24, 36, 12, 12][i] }}
          >
            {i === 1 ? (
              <button
                type="button"
                aria-label="Photography"
                aria-expanded={expanded}
                onClick={() => expand(!expanded)}
              >
                {expanded ? <CaretDownIcon /> : <CaretRightIcon />}
              </button>
            ) : (
              <span />
            )}
            <button type="button" aria-pressed={target === i} onClick={() => pick(i)} title={name}>
              <FolderIcon />
              <bdi>{name}</bdi>
              {target === i && <CheckIcon />}
            </button>
          </div>
        ),
      )}
    </div>
  )
}

export function Menus(demo: Demo) {
  const { zh, folder, rename, show } = demo
  return (
    <div className={styles.sheet}>
      <h1>{zh ? '菜单与文件夹' : 'Menus & folders'}</h1>
      <div className={styles.menus}>
        {(zh ? ['普通菜单', '文件操作', '账户菜单'] : ['Text menu', 'File actions', 'Account menu']).map(
          (label, i) => (
            <div key={label}>
              <h3>{label}</h3>
              <SampleMenu demo={demo} plain={i === 0} account={i === 2} />
            </div>
          ),
        )}
      </div>
      <div className={styles.columns}>
        <section>
          <h3>{zh ? '原位编辑' : 'Inline rename'}</h3>
          <div className={styles.inline}>
            <FolderIcon />
            <input
              aria-label={zh ? '文件夹名称' : 'Folder name'}
              value={folder}
              onChange={e => rename(e.target.value)}
            />
            <button aria-label={zh ? '确认' : 'Confirm'} onClick={() => show('dialog')}>
              <CheckIcon />
            </button>
            <button aria-label={zh ? '取消' : 'Cancel'} onClick={() => rename('Hokkaido')}>
              <XIcon />
            </button>
          </div>
          <p>{zh ? '仅修改本地示例。' : 'Changes only affect this sample.'}</p>
        </section>
        <section>
          <h3>{zh ? '目标文件夹' : 'Destination folder'}</h3>
          <Picker {...demo} />
        </section>
      </div>
    </div>
  )
}

function FileForm(demo: Demo) {
  const { zh, show, filename, edit, tag, setTag, target, pick, saved, save } = demo
  const title = demo.panel === 'upload' ? (zh ? '上传图片' : 'Upload images') : zh ? '编辑图片' : 'Edit image'
  const reset = () => {
    save(false)
    edit('2026 冬季旅行 · Hokkaido.webp')
    pick(1)
    setTag('Winter')
    show(null)
  }
  return (
    <form
      className={styles.form}
      role="dialog"
      aria-label={title}
      onChange={() => save(false)}
      onSubmit={e => {
        e.preventDefault()
        save(!demo.panel)
        show(null)
      }}
    >
      <h2>{title}</h2>
      <label>
        {zh ? '文件名' : 'File name'}
        <input value={filename} onChange={e => edit(e.target.value)} />
      </label>
      <label>
        {zh ? '目标文件夹' : 'Destination folder'}
        <span className="lab-select">
          <select value={target} onChange={e => pick(Number(e.target.value))}>
            {[
              zh ? '根目录' : 'Root',
              'Photography',
              'Photography / 2026 冬季旅行 · Hokkaido',
              zh ? '自然风景与旅行摄影' : 'Nature and travel photography',
              'Artwork',
              'References',
            ].map((n, i) => (
              <option key={i} value={i}>
                {n}
              </option>
            ))}
          </select>
          <CaretDownIcon />
        </span>
      </label>
      <div className={styles.tags}>
        <label>
          {zh ? '标签' : 'Tags'}
          <input value={tag} onChange={e => setTag(e.target.value)} />
        </label>
        <div>
          <span>Hokkaido</span>
          <span>{zh ? '冬季旅行' : 'Travel'}</span>
          <span>Winter</span>
        </div>
        {tag.trim().toLowerCase() === 'winter' && (
          <p className={styles.error}>
            <WarningIcon />
            {zh ? '此标签已添加' : 'This tag has already been added'}
          </p>
        )}
      </div>
      <p aria-live="polite">
        {saved && !demo.panel
          ? zh
            ? '已确认示例，图库未修改。'
            : 'Sample confirmed. No gallery changes.'
          : zh
            ? '你的图片仅对自己可见。此示例不会修改图库。'
            : 'Only you can see these images. This sample does not change your gallery.'}
      </p>
      <footer>
        <button type="button" onClick={reset}>
          {zh ? '取消' : 'Cancel'}
        </button>
        <button type="submit" className="lab-primary">
          {zh ? '确认' : 'Confirm'}
        </button>
      </footer>
    </form>
  )
}

export function EditForm(demo: Demo) {
  return (
    <div className={styles.stage}>
      <FileForm {...demo} />
    </div>
  )
}

function Popup(demo: Demo) {
  const { zh, panel, show } = demo
  if (panel === 'dialog' || panel === 'upload') return <FileForm {...demo} />
  if (panel === 'folder')
    return (
      <form
        className={styles.form}
        role="dialog"
        onSubmit={e => {
          e.preventDefault()
          show(null)
        }}
      >
        <h2>{zh ? '新建文件夹' : 'New folder'}</h2>
        <label>
          {zh ? '文件夹名称' : 'Folder name'}
          <input value={demo.folder} onChange={e => demo.rename(e.target.value)} />
        </label>
        <Picker {...demo} />
        <footer>
          <button type="button" onClick={() => show(null)}>
            {zh ? '取消' : 'Cancel'}
          </button>
          <button type="submit" className="lab-primary">
            {zh ? '确认' : 'Confirm'}
          </button>
        </footer>
      </form>
    )
  if (panel === 'filters' || panel === 'tags') {
    const labels =
      panel === 'filters'
        ? zh
          ? ['横图', '竖图', '方图']
          : ['Landscape', 'Portrait', 'Square']
        : ['Hokkaido', zh ? '冬季旅行' : 'Travel', 'Winter']
    return (
      <div className={styles.menu} data-sample-menu="">
        {labels.map(t => (
          <div key={t}>
            <button onClick={() => show(null)}>{t}</button>
          </div>
        ))}
      </div>
    )
  }
  return <SampleMenu demo={demo} account={panel === 'account'} />
}

export function Overlay(demo: Demo) {
  const { panel, show } = demo
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = host.current!
    const trigger = document.activeElement
    if (!panel || !(trigger instanceof HTMLElement) || !el.parentElement?.contains(trigger)) return
    el.querySelector<HTMLElement>('input,button')?.focus({ preventScroll: true })
    return () => {
      if (trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [panel])
  return (
    <div ref={host}>
      {panel && (
        <div
          className={styles.overlay}
          data-kind={panel}
          onClick={e => {
            if (e.currentTarget === e.target) show(null)
          }}
        >
          <Popup {...demo} />
        </div>
      )}
    </div>
  )
}

export function Surfaces({ zh }: { zh: boolean }) {
  return (
    <div className={styles.sheet}>
      <h1>Neutral Graphite</h1>
      <p>
        {zh
          ? '工作台设计标准 · 正式页面尚未迁移'
          : 'Confirmed design colors. The live workspace still uses the previous theme.'}
      </p>
      <div className={styles.columns}>
        <section>
          <h3>{zh ? '文字与操作' : 'Text & actions'}</h3>
          <div className={styles.typeList}>
            {['strong', 'primary', 'secondary', 'muted', 'disabled', 'inverse'].map((name, i) => (
              <div key={name}>
                <code>text-{name}</code>
                <span style={{ color: 'var(--text-' + name + ')' }}>
                  {
                    [
                      '私人图库 · Gallery',
                      'Natural light 自然光',
                      'Illustrations / 壁纸与插画',
                      '2026-12-26 · 2.48 MB',
                      'Unavailable 暂不可用',
                      'Workspace 工作台',
                    ][i]
                  }
                </span>
              </div>
            ))}
            <div>
              <code>link</code>
              <a href="#gallery">{zh ? '图库预览' : 'Gallery preview'}</a>
            </div>
            <div>
              <code>brand</code>
              <b>GoFurry Workspace</b>
            </div>
          </div>
          <div className={styles.actions}>
            <button className="lab-primary">{zh ? '确认' : 'Confirm'}</button>
            <button>{zh ? '取消' : 'Cancel'}</button>
            <span>{zh ? '品牌强调' : 'Brand accent'}</span>
          </div>
          <div className={styles.tones}>
            {(['success', 'warning', 'danger', 'info'] as const).map((tone, i) => {
              const Icon = [CheckIcon, WarningIcon, XIcon, InfoIcon][i]
              return (
                <span
                  key={tone}
                  style={{ background: 'var(--' + tone + '-surface)', color: 'var(--' + tone + ')' }}
                >
                  <Icon />
                  {zh
                    ? ['已保存', '容量不足', '读取失败', '仅自己可见'][i]
                    : ['Saved', 'Low storage', 'Read failed', 'Private'][i]}
                </span>
              )
            })}
          </div>
        </section>
        <section>
          <h3>{zh ? '表面与边界' : 'Surfaces & borders'}</h3>
          <div className={styles.surfaces}>
            {['canvas', 'shell', 'surface', 'field', 'elevated', 'hover', 'active', 'selected'].map(
              (s, i) => (
                <div key={s} style={{ background: 'var(--' + s + ')' }}>
                  <FolderIcon />
                  <strong>{s}</strong>
                  <span>海岸 · Coast</span>
                  <small>{i + 1}.25 MB</small>
                </div>
              ),
            )}
          </div>
          <div className={styles.lines}>
            {[
              'divider-subtle',
              'divider',
              'control-border',
              'control-hover-border',
              'control-border-strong',
              'focus-indicator',
            ].map(k => (
              <code key={k} style={{ borderColor: 'var(--' + k + ')' }}>
                {k}
              </code>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
