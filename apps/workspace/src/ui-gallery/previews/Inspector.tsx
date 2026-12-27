import { useState } from 'react'
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { useTokens } from '../Tokens'
import styles from './Inspector.module.scss'

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(start => {
    const s = parseInt(hex.slice(start, start + 2), 16) / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string) {
  if (![a, b].every(value => /^#[0-9a-f]{6}$/i.test(value))) return null
  const x = luminance(a),
    y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

const usage = {
  canvas: ['Work area', '工作区'],
  shell: ['Header and sidebar', '顶栏与侧栏'],
  surface: ['Secondary surface', '普通表面'],
  'surface-subtle': ['Subtle surface', '弱背景'],
  field: ['Input', '输入区域'],
  elevated: ['Raised surface', '浮层表面'],
  hover: ['Hover', '悬停'],
  active: ['Press', '按下'],
  selected: ['Selection', '选中'],
  'text-strong': ['Title', '标题'],
  'text-primary': ['Body', '正文'],
  'text-secondary': ['Caption', '辅助文字'],
  'text-muted': ['Metadata', '次要信息'],
  'text-disabled': ['Unavailable', '禁用文字'],
  'text-inverse': ['Inverse text', '反色文字'],
  'tooltip-foreground': ['Tooltip text', '工具提示文字'],
  'tooltip-background': ['Tooltip fill', '工具提示背景'],
  'divider-subtle': ['Fine separation', '弱分隔'],
  divider: ['Separation', '分隔线'],
  'choice-border': ['Checkbox and radio edge', '勾选与单选边界'],
  'switch-track': ['Off track', '关闭时的开关轨道'],
  'control-border': ['Field edge', '控件边界'],
  'control-hover-border': ['Hover edge', '悬停边界'],
  primary: ['Primary fill', '主操作背景'],
  'primary-hover': ['Primary hover', '主操作悬停'],
  'primary-active': ['Primary press', '主操作按下'],
  'primary-foreground': ['Primary label', '主操作文字'],
  brand: ['Accent', '品牌强调'],
  'brand-hover': ['Accent hover', '强调悬停'],
  'brand-soft': ['Accent surface', '强调背景'],
  link: ['Text link', '文本链接'],
  'focus-indicator': ['Keyboard focus', '键盘焦点'],
  'control-border-strong': ['Essential edge', '必要控件边界'],
  success: ['Success', '成功文字'],
  'success-surface': ['Success fill', '成功背景'],
  warning: ['Warning', '警告文字'],
  'warning-surface': ['Warning fill', '警告背景'],
  danger: ['Danger', '危险文字'],
  'danger-surface': ['Danger fill', '危险背景'],
  info: ['Info', '信息文字'],
  'info-surface': ['Info fill', '信息背景'],
  'scrollbar-thumb': ['Scrollbar', '滑块'],
  'scrollbar-thumb-hover': ['Scrollbar hover', '滑块悬停'],
  'scrollbar-thumb-active': ['Scrollbar drag', '滑块拖动'],
}
type Token = keyof typeof usage
const checks: [Token, Token[], number | null][] = [
  [
    'text-primary',
    ['canvas', 'surface-subtle', 'shell', 'surface', 'field', 'elevated', 'hover', 'active', 'selected'],
    4.5,
  ],
  [
    'text-secondary',
    ['canvas', 'surface-subtle', 'shell', 'surface', 'field', 'elevated', 'hover', 'active', 'selected'],
    4.5,
  ],
  [
    'text-muted',
    ['canvas', 'surface-subtle', 'surface', 'elevated', 'field', 'hover', 'active', 'selected'],
    4.5,
  ],
  ['text-strong', ['canvas', 'surface-subtle', 'elevated'], 4.5],
  ['brand', ['canvas', 'brand-soft', 'selected'], 4.5],
  ['brand-hover', ['brand-soft'], 4.5],
  ['link', ['canvas'], 4.5],
  ['primary-foreground', ['primary', 'primary-hover', 'primary-active'], 4.5],
  ['text-inverse', ['success', 'warning', 'danger', 'info', 'brand'], 4.5],
  ['tooltip-foreground', ['tooltip-background'], 4.5],
  ['control-border', ['field', 'canvas'], null],
  ['control-hover-border', ['field'], null],
  ['choice-border', ['canvas', 'shell', 'surface', 'elevated'], 3],
  ['switch-track', ['canvas', 'shell', 'surface', 'elevated'], 3],
  ['control-border-strong', ['field', 'canvas', 'surface', 'elevated'], 3],
  ['focus-indicator', ['canvas', 'surface-subtle', 'shell', 'surface', 'elevated', 'field', 'selected'], 3],
  ['success', ['success-surface'], 4.5],
  ['warning', ['warning-surface'], 4.5],
  ['danger', ['danger-surface'], 4.5],
  ['info', ['info-surface'], 4.5],
  ['scrollbar-thumb', ['canvas', 'shell', 'surface', 'elevated'], 3],
  ['scrollbar-thumb-hover', ['canvas', 'shell', 'surface', 'elevated'], 3],
  ['scrollbar-thumb-active', ['canvas', 'shell', 'surface', 'elevated'], 3],
  ['divider', ['shell'], null],
  ['divider-subtle', ['canvas'], null],
  ['text-disabled', ['shell'], null],
]

export function Inspector({ zh }: { zh: boolean }) {
  const token = useTokens()
  const values = Object.fromEntries(Object.keys(usage).map(k => [k, token(k).toUpperCase()]))
  const [copied, set] = useState('')
  if (!values.canvas) return null
  async function copy(el: HTMLButtonElement, k: Token) {
    try {
      await navigator.clipboard.writeText(values[k])
      set(k + values[k])
    } catch {
      const range = document.createRange()
      range.selectNodeContents(el.querySelector('code')!)
      window.getSelection()?.removeAllRanges()
      window.getSelection()?.addRange(range)
    }
  }
  return (
    <div className={styles.inspector}>
      <section>
        <h2>{zh ? '语义颜色' : 'Semantic tokens'}</h2>
        <p>{zh ? '点击色值复制 HEX' : 'Click a value to copy its HEX code.'}</p>
        {(Object.keys(values) as Token[]).map(key => (
          <div key={key} className={styles.token}>
            <span style={{ background: values[key] }} />
            <code>{key}</code>
            <button onClick={e => void copy(e.currentTarget, key)}>
              <code>{values[key]}</code>
              {copied === key + values[key] ? <CheckIcon /> : <CopyIcon />}
            </button>
            <small>{usage[key][zh ? 1 : 0]}</small>
          </div>
        ))}
      </section>
      <section>
        <h2>{zh ? '对比度' : 'Contrast'} · WCAG AA</h2>
        <p>
          {zh
            ? '文字按 4.5，必要控件按 3 检查。↓ 标记受限组合，禁用与装饰仅供参考。'
            : 'Text 4.5, essential controls 3. ↓ Restricted pairs. Disabled and decorative samples are informational.'}
        </p>
        {checks.flatMap(([fg, backgrounds, min]) =>
          backgrounds.map(bg => {
            const ratio = contrast(values[fg], values[bg])
            const pass = min === null || ratio === null ? 'na' : ratio >= min
            return (
              <div key={fg + bg} className={styles.pair} data-pass={pass}>
                <code>
                  {fg} / {bg}
                </code>
                <strong>{ratio === null ? '—' : ratio.toFixed(2) + '∶1'}</strong>
                <small>{pass === 'na' ? '—' : (pass ? '✓ ' : '↓ ') + min}</small>
              </div>
            )
          }),
        )}
      </section>
    </div>
  )
}
