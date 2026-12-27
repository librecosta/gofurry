import { useEffect, useState } from 'react'
import { MenuItem } from '../../ui/floating/Menu'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { ArrowClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import { FloppyDiskIcon } from '@phosphor-icons/react/dist/csr/FloppyDisk'
import { SkipBackIcon } from '@phosphor-icons/react/dist/csr/SkipBack'
import { SkipForwardIcon } from '@phosphor-icons/react/dist/csr/SkipForward'
import { Button, IconButton } from '../../ui/actions/Actions'
import { ButtonGroup } from '../../ui/actions/ButtonGroup'
import { SplitButton } from '../../ui/actions/SplitButton'
import { ActionRow } from '../../ui/actions/ActionRow'
import {
  Zoom,
  Browse,
  Transfer,
  ImageCommands,
  Rows,
  ActionSurfaces,
  variants,
  type Demo,
} from './GroupPatterns'
import styles from './Groups.module.scss'

const sizes = ['sm', 'md', 'lg', 'xl'] as const

function Groups({ zh, run }: Demo) {
  const [disabled, disable] = useState(false)
  const [busy, load] = useState(false)
  const undo = zh ? '撤销' : 'Undo',
    redo = zh ? '重做' : 'Redo'
  return (
    <>
      <h2>{zh ? '独立指令' : 'Independent commands'}</h2>
      <ActionRow>
        <ButtonGroup aria-label={zh ? '编辑记录' : 'Edit history'} disabled={disabled}>
          <IconButton disabled aria-label={zh ? '最早版本' : 'First version'}>
            <SkipBackIcon />
          </IconButton>
          <Button icon={<ArrowCounterClockwiseIcon />} loading={busy} onClick={() => run(undo)}>
            {undo}
          </Button>
          <Button icon={<ArrowClockwiseIcon />} onClick={() => run(redo)}>
            {redo}
          </Button>
          <IconButton
            aria-label={zh ? '最新版本' : 'Latest version'}
            onClick={() => run(zh ? '最新版本' : 'Latest version')}
          >
            <SkipForwardIcon />
          </IconButton>
        </ButtonGroup>
        <label>
          <input type="checkbox" checked={disabled} onChange={e => disable(e.target.checked)} />
          {zh ? '整组禁用' : 'Disable group'}
        </label>
        <label>
          <input type="checkbox" checked={busy} onChange={e => load(e.target.checked)} />
          {zh ? '撤销加载中' : 'Undo loading'}
        </label>
      </ActionRow>
      <div className={styles.sizes}>
        <div className={styles.legend}>
          <span>{zh ? '尺寸' : 'Size'}</span>
          <span>Outline</span>
          <span>Secondary</span>
        </div>
        {sizes.map(size => (
          <div data-sample-size={size} key={size}>
            <code>{size.toUpperCase()}</code>
            {(['outline', 'secondary'] as const).map(variant => (
              <ActionRow key={variant}>
                <Zoom zh={zh} run={run} variant={variant} size={size} />
                <Browse zh={zh} run={run} variant={variant} size={size} />
              </ActionRow>
            ))}
          </div>
        ))}
      </div>
      <h2>{zh ? '边界与长文本' : 'Edge cases and long labels'}</h2>
      <div className={styles.stack}>
        <ActionRow>
          <ButtonGroup aria-label={zh ? '单个操作' : 'One action'}>
            <Button onClick={() => run(undo)}>{undo}</Button>
          </ButtonGroup>
          <ButtonGroup variant="secondary" aria-label={zh ? '独立加载' : 'Independent loading'}>
            <Button icon={<ArrowCounterClockwiseIcon />} loading>
              {undo}
            </Button>
            <Button icon={<ArrowClockwiseIcon />} onClick={() => run(redo)}>
              {redo}
            </Button>
          </ButtonGroup>
          <Zoom zh={zh} run={run} disabled />
          <ButtonGroup disabled variant="secondary" aria-label={zh ? '无法浏览' : 'Browsing disabled'}>
            <Button>{zh ? '上一张' : 'Previous'}</Button>
            <Button>{zh ? '下一张' : 'Next'}</Button>
          </ButtonGroup>
        </ActionRow>
        <ButtonGroup aria-label={zh ? '对照浏览' : 'Compare images'}>
          <Button icon={<ArrowLeftIcon />} onClick={() => run('Hokkaido')}>
            {zh ? '返回上一张旅行摄影作品' : 'Previous travel photograph'}
          </Button>
          <Button onClick={() => run('Hokkaido · 100%')}>
            {zh ? '恢复原始尺寸' : 'Restore original size'}
          </Button>
          <Button trailingIcon={<ArrowRightIcon />} onClick={() => run('Hokkaido · 2026')}>
            {zh ? '查看下一张' : 'Next image'}
          </Button>
        </ButtonGroup>
      </div>
    </>
  )
}

function SplitSamples({ zh, run }: Demo) {
  const [disabled, disable] = useState(false)
  const [primaryDisabled, disablePrimary] = useState(false)
  const [loading, load] = useState(false)
  const [open, setOpen] = useState(false)
  const [during, setDuring] = useState('none')
  const [count, setCount] = useState(0)
  const label = zh ? '保存' : 'Save'
  const options = zh ? ['另存为', '保存副本'] : ['Save as', 'Save a copy']
  const menu = options.map(name => <MenuItem key={name} label={name} onClick={() => run(name)} />)
  useEffect(() => {
    if (!open || during === 'none') return
    const timer = window.setTimeout(() => {
      if (during === 'disabled') disable(true)
      else load(true)
    }, 1500)
    return () => clearTimeout(timer)
  }, [open, during])
  return (
    <>
      <h2>{zh ? '默认操作与菜单' : 'Default action and menu'}</h2>
      <form
        className={styles.stack}
        onSubmit={e => {
          e.preventDefault()
          setCount(n => n + 1)
          run(label)
        }}
      >
        <ActionRow>
          <SplitButton
            icon={<FloppyDiskIcon />}
            type="submit"
            menuLabel={zh ? '更多保存方式' : 'More save options'}
            menu={menu}
            disabled={disabled}
            primaryDisabled={primaryDisabled}
            loading={loading}
            onOpenChange={setOpen}
          >
            {label}
          </SplitButton>
          <span>
            {zh ? '表单提交' : 'Form submissions'} · {count}
          </span>
        </ActionRow>
        <ActionRow>
          <label>
            <input
              type="checkbox"
              checked={primaryDisabled}
              onChange={e => disablePrimary(e.target.checked)}
            />
            {zh ? '仅禁用主操作' : 'Disable main action'}
          </label>
          <label>
            <input type="checkbox" checked={disabled} onChange={e => disable(e.target.checked)} />
            {zh ? '整组禁用' : 'Disable both'}
          </label>
          <label>
            <input type="checkbox" checked={loading} onChange={e => load(e.target.checked)} />
            {zh ? '加载中' : 'Loading'}
          </label>
          <label>
            {zh ? '菜单打开 1.5 秒后' : 'After 1.5 s open'}
            <select value={during} onChange={e => setDuring(e.target.value)}>
              <option value="none">{zh ? '保持原状' : 'No change'}</option>
              <option value="disabled">{zh ? '禁用' : 'Disable'}</option>
              <option value="loading">{zh ? '开始加载' : 'Start loading'}</option>
            </select>
          </label>
        </ActionRow>
      </form>
      <div className={styles.sizes}>
        <div className={styles.legend}>
          <span>{zh ? '尺寸' : 'Size'}</span>
          {variants.map(v => (
            <span key={v}>{v}</span>
          ))}
        </div>
        {sizes.map(size => (
          <div key={size} data-sample-size={size}>
            <code>{size.toUpperCase()}</code>
            {variants.map(variant => (
              <SplitButton
                key={variant}
                variant={variant}
                size={size}
                menuLabel={zh ? '更多保存方式' : 'More save options'}
                menu={menu}
                onClick={() => run(label)}
              >
                {label}
              </SplitButton>
            ))}
          </div>
        ))}
      </div>
      <h2>{zh ? '前置图标' : 'Leading icons'}</h2>
      <ActionRow>
        {variants.map(variant => (
          <Transfer key={variant} variant={variant} zh={zh} run={run} />
        ))}
      </ActionRow>
      <h2>{zh ? '仅主操作禁用、整组禁用、加载中' : 'Main action disabled, both disabled and loading'}</h2>
      <ActionRow>
        <Transfer zh={zh} run={run} primaryDisabled />
        <Transfer zh={zh} run={run} variant="outline" disabled />
        <Transfer zh={zh} run={run} variant="primary" loading />
      </ActionRow>
    </>
  )
}

export function GroupSamples({ page, zh }: { page: string; zh: boolean }) {
  const [recent, setRecent] = useState({ name: '', count: 0 })
  const demo = { zh, run: (name: string) => setRecent(v => ({ name, count: v.count + 1 })) }
  const pages = {
    'button-group': ['ButtonGroup', Groups],
    'split-button': ['SplitButton', SplitSamples],
    'action-row': ['ActionRow', Rows],
  } as const
  const [title, Examples] = pages[page as keyof typeof pages]
  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <h1>{title}</h1>
        <output>
          {recent.name
            ? (zh ? '最近操作' : 'Last action') + ' · ' + recent.name + ' (' + recent.count + ')'
            : zh
              ? '本地示例，操作不会更改实际文件。'
              : 'Local examples only. Actions leave files untouched.'}
        </output>
      </div>
      <Examples {...demo} />
      {page === 'button-group' && (
        <>
          <ImageCommands {...demo} />
          <ActionSurfaces zh={zh}>
            <Zoom {...demo} />
            <Zoom {...demo} variant="secondary" />
          </ActionSurfaces>
        </>
      )}
      {page === 'split-button' && (
        <ActionSurfaces zh={zh}>
          <Transfer {...demo} variant="secondary" download />
          <Transfer {...demo} variant="outline" />
        </ActionSurfaces>
      )}
    </div>
  )
}
