import { useRef, useLayoutEffect } from 'react'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { GearIcon } from '@phosphor-icons/react/dist/csr/Gear'
import { UserIcon } from '@phosphor-icons/react/dist/csr/User'
import { SignOutIcon } from '@phosphor-icons/react/dist/csr/SignOut'
import { createPortal } from 'react-dom'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { ArrowBendUpRightIcon } from '@phosphor-icons/react/dist/csr/ArrowBendUpRight'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { CheckCircleIcon } from '@phosphor-icons/react/dist/csr/CheckCircle'
import { WarningIcon } from '@phosphor-icons/react/dist/csr/Warning'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { XCircleIcon } from '@phosphor-icons/react/dist/csr/XCircle'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { Button, IconButton } from '../../ui/components/Button'
import { Divider } from '../../ui/components/Layout'
import { TextInput } from '../../ui/components/TextInput'
import type { Demo } from './ColorLab'
import styles from './Scenes.module.scss'
import tips from '../../ui/components/Tooltip.module.scss'

function SampleMenu({ zh, show, account = false }: Pick<Demo, 'zh' | 'show'> & { account?: boolean }) {
  const labels = account
    ? zh
      ? ['个人中心', '偏好设置', '退出登录']
      : ['Profile', 'Preferences', 'Sign out']
    : zh
      ? ['重命名', '移动到…', '删除']
      : ['Rename', 'Move to…', 'Delete']
  return (
    <div className={'popup ' + styles.popup}>
      <button className="item" onClick={() => show('dialog')}>
        {account ? <UserIcon /> : <PencilSimpleIcon />}
        {labels[0]}
      </button>
      <button className="item" data-highlighted="" onClick={() => show('dialog')}>
        {account ? <GearIcon /> : <ArrowBendUpRightIcon />}
        {labels[1]}
      </button>
      <Divider />
      <button className="item" data-danger={!account} onClick={() => show('dialog')}>
        {account ? <SignOutIcon /> : <TrashIcon />}
        {labels[2]}
      </button>
    </div>
  )
}

// Each panel owns its overlay host. Neither portal falls back to the document's palette.
export function Overlay({ zh, panel, show }: Demo) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const pane = host.current!.parentElement!
    if (panel !== 'menu' && panel !== 'folders') return
    const anchor = pane.querySelector<HTMLElement>('[data-menu-anchor="' + panel + '"]')
    const menu = host.current!.querySelector<HTMLElement>('.popup')
    if (!anchor || !menu) return
    const place = () => {
      const area = pane.getBoundingClientRect()
      const rect = anchor.getBoundingClientRect()
      menu.style.right =
        Math.max(8, Math.min(area.right - rect.right, area.width - menu.offsetWidth - 8)) + 'px'
      menu.style.top =
        Math.max(8, Math.min(rect.bottom - area.top + 6, area.height - menu.offsetHeight - 8)) + 'px'
    }
    const observer = new ResizeObserver(place)
    observer.observe(pane)
    place()
    return () => observer.disconnect()
  }, [panel])
  useLayoutEffect(() => {
    const el = host.current!
    const trigger = document.activeElement
    if (!panel || !(trigger instanceof HTMLElement) || !el.parentElement?.contains(trigger)) return
    el.querySelector('button')?.focus({ preventScroll: true })
    return () => {
      if (trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [panel])

  const dismiss = () => show(null)
  const title = zh ? '确认操作' : 'Confirm action'
  return (
    <div ref={host}>
      {panel &&
        host.current &&
        createPortal(
          <div
            className={styles.overlay}
            data-kind={panel}
            onClick={e => {
              if (e.target === e.currentTarget) dismiss()
            }}
          >
            {panel === 'dialog' ? (
              <div role="dialog" aria-label={title} className={styles.dialog}>
                <h2>{title}</h2>
                <p>
                  {zh
                    ? '这是配色预览。确认后仅关闭此弹窗，不会修改图库。'
                    : 'This is a color preview. Confirming closes this dialog without changing the gallery.'}
                </p>
                <footer>
                  <Button onClick={dismiss}>{zh ? '取消' : 'Cancel'}</Button>
                  <Button className={styles.primary} variant="primary" onClick={dismiss}>
                    {zh ? '确认' : 'Confirm'}
                  </Button>
                </footer>
              </div>
            ) : panel === 'folders' ? (
              <div className={'popup ' + styles.popup}>
                {['Artwork', 'Wallpapers', 'Photography'].map((name, i) => (
                  <button
                    key={name}
                    className="item"
                    aria-current={i === 0 ? 'true' : undefined}
                    onClick={dismiss}
                  >
                    <FolderIcon />
                    {name}
                  </button>
                ))}
              </div>
            ) : panel === 'menu' ? (
              <div className={'popup ' + styles.popup}>
                <button className="item" onClick={() => show('dialog')}>
                  <FolderPlusIcon />
                  {zh ? '新建文件夹' : 'New folder'}
                </button>
                <button className="item" onClick={() => show('dialog')}>
                  <UploadSimpleIcon />
                  {zh ? '上传图片' : 'Upload images'}
                </button>
                <Divider />
                <button className="item" onClick={dismiss}>
                  <TagIcon />
                  {zh ? '管理标签' : 'Manage tags'}
                </button>
              </div>
            ) : (
              <SampleMenu zh={zh} show={show} account />
            )}
          </div>,
          host.current,
        )}
    </div>
  )
}

export function Controls(props: Demo) {
  const { zh, show, term, search } = props
  const menu = () => show('menu')
  const dialog = () => show('dialog')
  const labels = zh
    ? ['已保存更改', '可用容量不足', '无法读取此文件', '这些图片仅自己可见']
    : ['Changes saved', 'Low storage', 'Could not read this file', 'Only you can see these images']
  return (
    <div className={styles.sheet}>
      <header>
        <h1>{zh ? '控件与浮层' : 'Controls & overlays'}</h1>
        <div className={styles.row}>
          <Button data-menu-anchor="menu" aria-expanded={props.panel === 'menu'} onClick={menu}>
            {zh ? '菜单' : 'Menu'}
            <CaretDownIcon />
          </Button>
          <Button variant="primary" className={styles.primary} onClick={dialog}>
            {zh ? '打开弹窗' : 'Open dialog'}
          </Button>
        </div>
      </header>
      <div className={styles.split}>
        <div>
          <section>
            <h2>{zh ? '按钮' : 'Actions'}</h2>
            <div className={styles.row}>
              <Button className={styles.primary} variant="primary" onClick={dialog}>
                <PlusIcon />
                Primary
              </Button>
              <Button variant="secondary" onClick={menu}>
                Secondary
              </Button>
              <Button className={styles.outline} onClick={dialog}>
                Outline
              </Button>
              <Button variant="ghost" onClick={menu}>
                Ghost
              </Button>
              <Button variant="danger" onClick={dialog}>
                Danger
              </Button>
              <IconButton aria-label={zh ? '更多' : 'More'} onClick={menu}>
                <DotsThreeIcon weight="bold" />
              </IconButton>
            </div>
            <div className={styles.row}>
              <Button className={styles.hover}>Hover</Button>
              <Button className={styles.active}>Active</Button>
              <Button className={styles.selected}>
                <CheckIcon />
                Selected
              </Button>
              <Button disabled>Disabled</Button>
              <Button className={styles.focus}>Keyboard focus</Button>
            </div>
          </section>
          <section>
            <h2>{zh ? '输入与选择' : 'Fields & selection'}</h2>
            <div className={styles.inputs}>
              <label>
                {zh ? '文件夹名称' : 'Folder name'}
                <TextInput value={term} placeholder="Artwork" onChange={e => search(e.target.value)} />
              </label>
              <label>
                {zh ? '搜索' : 'Search'}
                <span className={styles.search}>
                  <MagnifyingGlassIcon />
                  <input
                    type="search"
                    placeholder={zh ? '搜索图片' : 'Search images'}
                    value={term}
                    onChange={e => search(e.target.value)}
                  />
                </span>
              </label>
              <label>
                {zh ? '默认边框' : 'Control border'}
                <TextInput value="Illustrations" readOnly />
              </label>
              <label>
                {zh ? '下拉选择' : 'Dropdown'}
                <Button
                  data-menu-anchor="folders"
                  aria-expanded={props.panel === 'folders'}
                  onClick={() => show('folders')}
                >
                  {zh ? '移动到…' : 'Move to…'}
                  <CaretDownIcon />
                </Button>
              </label>
            </div>
          </section>
          <section>
            <h2>{zh ? '操作状态' : 'Primary states'}</h2>
            <div className={styles.row}>
              <Button className={styles.primary} variant="primary">
                Primary
              </Button>
              <Button className={styles.primary} variant="primary" data-state="hover">
                Hover
              </Button>
              <Button className={styles.primary} variant="primary" data-state="active">
                Active
              </Button>
              <Button disabled variant="primary">
                Disabled
              </Button>
            </div>
          </section>
        </div>
        <div>
          <section>
            <h2>{zh ? '浮层与提示' : 'Menu & tooltip'}</h2>
            <div className={styles.layers}>
              <SampleMenu zh={zh} show={show} />
              <div className={styles.tipSample}>
                <span className={tips.tip}>{zh ? '新建文件夹' : 'New folder'}</span>
                <IconButton onClick={dialog} aria-label="New folder">
                  <FolderIcon />
                </IconButton>
              </div>
            </div>
          </section>
          <section>
            <h2>{zh ? '反馈' : 'Feedback'}</h2>
            <div className={styles.messages}>
              {(['success', 'warning', 'danger', 'info'] as const).map((tone, i) => {
                const Icon = [CheckCircleIcon, WarningIcon, XCircleIcon, InfoIcon][i]
                return (
                  <div
                    key={tone}
                    style={{ background: 'var(--' + tone + '-surface)', color: 'var(--' + tone + ')' }}
                  >
                    <Icon /> {labels[i]}
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

export function Typography({ zh }: { zh: boolean }) {
  const surfaces = ['canvas', 'shell', 'surface', 'field', 'elevated', 'hover', 'active', 'selected']
  return (
    <div className={styles.sheet}>
      <header>
        <h1>{zh ? '文字与表面' : 'Typography & surfaces'}</h1>
      </header>
      <div className={styles.split}>
        <section>
          <h2>{zh ? '文字层级' : 'Text hierarchy'}</h2>
          <div className={styles.typeList}>
            {['strong', 'primary', 'secondary', 'muted', 'disabled', 'inverse'].map((name, i) => (
              <div key={name}>
                <code>text-{name}</code>
                <span style={{ color: 'var(--text-' + name + ')' }}>
                  {
                    [
                      '私人图库 · Gallery',
                      'The coast at dusk 海岸暮色',
                      'Illustrations / 壁纸与插画',
                      '2026-12-23 · 19:42 · 2.48 MB',
                      'Unavailable 暂不可用',
                      'Workspace 工作台',
                    ][i]
                  }
                </span>
              </div>
            ))}
            <div>
              <code>link</code>
              <a href="#color-lab" onClick={e => e.preventDefault()}>
                查看原图 · View original
              </a>
            </div>
            <div>
              <code>brand</code>
              <b>GoFurry Workspace</b>
            </div>
          </div>
          <div className={styles.details}>
            <strong>海边与山野 · Fox at sunset — northern-forest-illustration-final-3840x2160.webp</strong>
            <p>3840 × 2160　 WebP　 2.48 MB</p>
            <p>36.40 MB / 100 MB　·　63.60 MB available</p>
          </div>
        </section>
        <section>
          <h2>{zh ? '表面与边界' : 'Surfaces & borders'}</h2>
          <div className={styles.surfaces}>
            {surfaces.map((s, i) => (
              <div key={s} style={{ background: 'var(--' + s + ')' }}>
                <FolderIcon />
                <strong>{s}</strong>
                <span>海岸 · Coast</span>
                <small>{i + 1}.25 MB</small>
              </div>
            ))}
          </div>
          <div className={styles.lines}>
            {['divider-subtle', 'divider', 'control-border', 'control-hover-border'].map(k => (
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
