import { useRef, useState } from 'react'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { Button, IconButton } from '../../ui/actions/Actions'
import { useTokens } from '../Tokens'
import styles from './Samples.module.scss'

export const variants = ['primary', 'secondary', 'outline', 'ghost'] as const
const states = {
  default: ['Default', '默认'],
  hover: ['Hover', '悬停'],
  pressed: ['Pressed', '按下'],
  disabled: ['Disabled', '禁用'],
  loading: ['Loading', '加载'],
  focus: ['Focus', '键盘焦点'],
  selected: ['Selected', '选中'],
  expanded: ['Expanded', '展开'],
}
type State = keyof typeof states
const surfaces = ['canvas', 'surface', 'elevated'] as const

function Samples({
  zh,
  rows,
  danger,
  live,
}: {
  zh: boolean
  rows: State[]
  danger: boolean
  live?: boolean
}) {
  const tone = danger ? 'danger' : 'neutral'
  const label = danger ? (zh ? '移除' : 'Remove') : zh ? '保存' : 'Save'
  return (
    <div className={styles.matrix}>
      <div className={styles.legend}>
        <span>{zh ? '状态' : 'State'}</span>
        {variants.map(v => (
          <span key={v}>{v}</span>
        ))}
        <span>Danger</span>
        <span>Icon</span>
      </div>
      {rows.map(state => {
        const toggle = state === 'selected' || state === 'expanded'
        const props = {
          disabled: state === 'disabled',
          loading: state === 'loading',
          'aria-pressed': state === 'selected' ? true : undefined,
          'aria-expanded': state === 'expanded' ? true : undefined,
        }
        return (
          <div key={state} data-state={state} inert={!live || state !== 'default'}>
            <span>{states[state][zh ? 1 : 0]}</span>
            {variants.map(variant =>
              toggle && (variant === 'primary' || variant === 'secondary') ? (
                <span key={variant}>—</span>
              ) : (
                <Button key={variant} {...props} variant={variant} tone={tone}>
                  {label}
                </Button>
              ),
            )}
            {toggle ? (
              <span>—</span>
            ) : (
              <Button {...props} variant="secondary" tone="danger" icon={<TrashIcon />}>
                {zh ? '删除' : 'Delete'}
              </Button>
            )}
            <IconButton
              {...props}
              tone={tone}
              aria-label={danger ? (zh ? '删除' : 'Delete') : zh ? '筛选' : 'Filter'}
            >
              {danger ? <TrashIcon /> : <SlidersHorizontalIcon />}
            </IconButton>
          </div>
        )
      })}
    </div>
  )
}

function Tone({ zh, danger, onClick }: { zh: boolean; danger: boolean; onClick: () => void }) {
  return (
    <Button variant="outline" aria-pressed={danger} onClick={onClick} icon={<TrashIcon />}>
      {zh ? '对照危险操作' : 'Compare danger tone'}
    </Button>
  )
}

export function Matrix({ zh }: { zh: boolean }) {
  const [danger, setDanger] = useState(false)
  return (
    <>
      <div className={styles.switches}>
        <Tone zh={zh} danger={danger} onClick={() => setDanger(!danger)} />
        <span>
          {zh
            ? '下表固定展示各状态。请在上方进行实际操作。'
            : 'Static states below. Try the interactive controls above.'}
        </span>
      </div>
      <div className={styles.reference}>
        <Samples zh={zh} danger={danger} rows={Object.keys(states) as State[]} />
      </div>
    </>
  )
}

const tokens = [
  'primary',
  'primary-hover',
  'primary-active',
  'primary-foreground',
  'text-primary',
  'text-secondary',
  'selected',
  'text-disabled',
  'divider-subtle',
  'divider',
  'focus-indicator',
  'action-secondary-bg',
  'action-secondary-hover',
  'action-secondary-active',
  'action-ghost-hover',
  'action-ghost-active',
  'action-outline-hover',
  'control-border',
  'control-hover-border',
]
const dangers = [
  'danger',
  'danger-surface',
  'danger-solid',
  'danger-solid-hover',
  'danger-solid-active',
  'danger-solid-foreground',
  'danger-soft-hover',
  'danger-soft-active',
  'danger-border',
  'danger-hover-border',
]

function Surface({
  zh,
  surface,
  danger,
  extra,
}: {
  zh: boolean
  surface: (typeof surfaces)[number]
  danger: boolean
  extra: boolean
}) {
  const scope = useRef<HTMLElement>(null)
  const value = useTokens(scope)
  return (
    <section ref={scope} data-action-surface={surface} className={styles.band}>
      <header>
        <h3>{surface}</h3>
        <code>{value(surface).toUpperCase()}</code>
        <span>
          {danger ? 'Danger' : 'Secondary'} ·{' '}
          {value(danger ? 'danger-surface' : 'action-secondary-bg').toUpperCase()}
        </span>
      </header>
      <Samples
        zh={zh}
        danger={danger}
        live
        rows={extra ? ['disabled', 'loading', 'selected'] : ['default', 'hover', 'pressed']}
      />
      <details>
        <summary>{zh ? '查看实际色值' : 'Inspect action colors'}</summary>
        <div className={styles.values}>
          {[...tokens, ...dangers].map(key => (
            <div key={key}>
              <i style={{ backgroundColor: 'var(--' + key + ')' }} />
              <code>{key}</code>
              <code>{value(key).toUpperCase()}</code>
            </div>
          ))}
        </div>
      </details>
    </section>
  )
}

export function Surfaces({ zh }: { zh: boolean }) {
  const [danger, setDanger] = useState(false)
  const [extra, setExtra] = useState(false)
  return (
    <>
      <h1>{zh ? '表面对照' : 'Surface matrix'}</h1>
      <div className={styles.switches}>
        <Tone zh={zh} danger={danger} onClick={() => setDanger(!danger)} />
        <Button variant="outline" aria-pressed={extra} onClick={() => setExtra(!extra)}>
          {zh ? '禁用、加载与选中' : 'Disabled, loading and selected'}
        </Button>
        <span>{zh ? '三种背景使用相同的 MD 按钮。' : 'Identical MD buttons on three backgrounds.'}</span>
      </div>
      <div className={styles.bands} data-action-surface="surface">
        {surfaces.map(v => (
          <Surface key={v} zh={zh} surface={v} danger={danger} extra={extra} />
        ))}
      </div>
    </>
  )
}
