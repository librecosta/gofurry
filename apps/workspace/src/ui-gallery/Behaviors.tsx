import { useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { Menu } from '@base-ui/react/menu'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { ArrowBendUpRightIcon } from '@phosphor-icons/react/dist/csr/ArrowBendUpRight'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { useTokens } from './Tokens'
import styles from './Behaviors.module.scss'

const durations = ['instant', 'fast', 'normal', 'panel', 'float-in', 'float-out', 'dialog']
const levels = ['none', 'sm', 'md', 'lg']

export function Behaviors({ motion, zh }: { motion: boolean; zh: boolean }) {
  const token = useTokens()
  const [simple, setSimple] = useState(false)
  const [replay, play] = useState(0)
  const [surface, setSurface] = useState('surface')
  const reduced = simple || token('motion-normal') === '0ms'
  const menu = zh ? ['重命名', '移动到…', '删除'] : ['Rename', 'Move to…', 'Delete']
  const items = menu.map((name, i) => {
    const Icon = [PencilSimpleIcon, ArrowBendUpRightIcon, TrashIcon][i]
    return (
      <Menu.Item className={styles.item} key={i} data-danger={i === 2}>
        <Icon />
        {name}
      </Menu.Item>
    )
  })
  return (
    <article className={styles.page} data-reduced={reduced}>
      <h1>{motion ? (zh ? '动效' : 'Motion') : zh ? '层级与阴影' : 'Elevation'}</h1>
      {motion ? (
        <>
          <p>
            {zh
              ? '颜色反馈使用 Fast，浮层只淡入淡出，较大的弹窗使用 Dialog。'
              : 'Fast for color feedback, opacity for floating surfaces, Dialog for larger overlays.'}
          </p>
          <div className={styles.actions}>
            <button onClick={() => play(n => n + 1)}>{zh ? '重新播放' : 'Replay'}</button>
            <button aria-pressed={simple} onClick={() => setSimple(!simple)}>
              {zh ? '模拟减少动态效果' : 'Simulate reduced motion'}
            </button>
            <span>
              {reduced ? (zh ? '已减少动态效果' : 'Reduced motion') : zh ? '常规动效' : 'Full motion'}
            </span>
          </div>
          <div className={styles.times}>
            {durations.map((d, i) => (
              <div key={d}>
                <code>--motion-{d}</code>
                <span>{simple ? '0ms' : token('motion-' + d)}</span>
                <div>
                  {replay > 0 && (
                    <i key={replay} style={{ animationDuration: reduced ? '0ms' : token('motion-' + d) }} />
                  )}
                </div>
                <span>
                  {
                    (zh
                      ? ['即时', '悬停', '状态切换', '指示器', '淡入', '淡出', '弹窗']
                      : ['Instant', 'Hover', 'Toggle', 'Indicator', 'Fade in', 'Fade out', 'Dialog'])[i]
                  }
                </span>
              </div>
            ))}
          </div>
          <div className={styles.curves}>
            {['standard', 'out', 'in'].map(e => (
              <code key={e}>
                --ease-{e}　{token('ease-' + e)}
              </code>
            ))}
          </div>
        </>
      ) : (
        <>
          <p>
            {zh
              ? '页面保持平面。浮层使用不透明的 Elevated 表面与柔和阴影。'
              : 'Pages stay flat. Floating surfaces use an opaque background and soft shadow.'}
          </p>
          <div className={styles.actions}>
            {['canvas', 'shell', 'surface', 'elevated'].map(s => (
              <button key={s} aria-pressed={surface === s} onClick={() => setSurface(s)}>
                {s}
              </button>
            ))}
          </div>
          <div className={styles.levels} style={{ background: 'var(--' + surface + ')' }}>
            {levels.map((v, i) => (
              <div key={v}>
                <div style={{ boxShadow: 'var(--shadow-' + v + ')' }}>
                  <FolderIcon />
                  {['None', 'Small', 'Medium', 'Large'][i]}
                </div>
                <code>--shadow-{v}</code>
                <span>
                  {
                    (zh
                      ? ['普通内容', '工具提示', '菜单与选择器', '弹窗']
                      : ['Content', 'Tooltip', 'Menu & select', 'Dialog'])[i]
                  }
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      <h2>{zh ? '交互示例' : 'Live examples'}</h2>
      <div className={styles.stage} style={{ background: 'var(--' + surface + ')' }}>
        <button className={styles.hover}>
          <FolderIcon />
          {zh ? '悬停反馈' : 'Hover feedback'}
        </button>
        <Menu.Root>
          <Menu.Trigger>
            {zh ? '文件菜单' : 'File menu'}
            <CaretDownIcon />
          </Menu.Trigger>
          <Menu.Portal data-workspace-design="" data-gallery-preview="" data-reduced={reduced}>
            <Menu.Positioner className={styles.positioner} align="start" sideOffset={6}>
              <Menu.Popup className={styles.menu}>
                {items.slice(0, 2)}
                <Menu.Separator className={styles.line} />
                {items[2]}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        <Dialog.Root>
          <Dialog.Trigger className="lab-primary">{zh ? '打开弹窗' : 'Open dialog'}</Dialog.Trigger>
          <Dialog.Portal data-workspace-design="" data-gallery-preview="" data-reduced={reduced}>
            <Dialog.Backdrop className={styles.backdrop} />
            <Dialog.Popup className={styles.dialog}>
              <Dialog.Title>{zh ? '移动图片' : 'Move images'}</Dialog.Title>
              <Dialog.Description>
                {zh
                  ? '将 12 张图片移至示例文件夹。仅演示弹窗。'
                  : 'Move 12 images into the sample folder. Preview only.'}
              </Dialog.Description>
              <div className={styles.destination}>
                <FolderIcon />
                Hokkaido <CheckIcon />
              </div>
              <footer>
                <Dialog.Close>{zh ? '取消' : 'Cancel'}</Dialog.Close>
                <Dialog.Close className="lab-primary">{zh ? '确认' : 'Confirm'}</Dialog.Close>
              </footer>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    </article>
  )
}
