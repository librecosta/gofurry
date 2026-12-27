import { useState } from 'react'
import { Dialog, DialogClose } from '../ui/floating/Dialog'
import { Button } from '../ui/actions/Actions'
import { Menu, MenuItem, MenuSeparator } from '../ui/floating/Menu'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { ArrowBendUpRightIcon } from '@phosphor-icons/react/dist/csr/ArrowBendUpRight'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { useTokens } from './Tokens'
import styles from './Behaviors.module.scss'

const durations = ['instant', 'fast', 'normal', 'panel', 'float-in', 'float-out', 'drawer-in', 'drawer-out']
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
    return <MenuItem label={name} icon={<Icon />} key={name} tone={i === 2 ? 'danger' : undefined} />
  })
  return (
    <article className={styles.page} data-reduced={reduced}>
      <h1>{motion ? (zh ? '动效' : 'Motion') : zh ? '层级与阴影' : 'Elevation'}</h1>
      {motion ? (
        <>
          <p>
            {zh
              ? '颜色反馈使用快速过渡，弹窗淡入淡出，抽屉从边缘滑入。'
              : 'Colors change quickly. Dialogs fade and drawers slide in from the edge.'}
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
                      ? ['即时', '悬停', '状态切换', '指示器', '淡入', '淡出', '抽屉进入', '抽屉退出']
                      : [
                          'Instant',
                          'Hover',
                          'Toggle',
                          'Indicator',
                          'Fade in',
                          'Fade out',
                          'Drawer in',
                          'Drawer out',
                        ])[i]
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
        <Menu
          label={zh ? '文件菜单' : 'File menu'}
          className={reduced ? styles.reduced : undefined}
          trigger={
            <button type="button">
              {zh ? '文件菜单' : 'File menu'}
              <CaretDownIcon />
            </button>
          }
        >
          {items.slice(0, 2)}
          <MenuSeparator />
          {items[2]}
        </Menu>
        <Dialog
          title={zh ? '移动图片' : 'Move images'}
          description={zh ? '将 12 张图片移至示例文件夹。' : 'Move 12 images into the sample folder.'}
          trigger={<Button variant="primary">{zh ? '打开弹窗' : 'Open dialog'}</Button>}
          footer={
            <>
              <DialogClose render={<Button>{zh ? '取消' : 'Cancel'}</Button>} />
              <DialogClose render={<Button variant="primary">{zh ? '确认' : 'Confirm'}</Button>} />
            </>
          }
        >
          <div className={styles.destination} data-reduced={reduced}>
            <FolderIcon />
            Hokkaido
            <CheckIcon />
          </div>
        </Dialog>
      </div>
    </article>
  )
}
