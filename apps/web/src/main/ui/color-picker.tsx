import { useState, type PointerEvent, type ReactElement } from 'react'
import type { Locale } from '../../locale-path'
import { TextField } from './fields'
import { Popover } from './overlays'
import styles from './color-picker.module.scss'

type HSV = { h: number; s: number; v: number }
const clamp = (value: number) => Math.min(1, Math.max(0, value))
const valid = /^#[\da-f]{6}$/i

function fromHex(hex: string, previous?: HSV): HSV {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  const v = Math.max(r, g, b)
  const d = v - Math.min(r, g, b)
  // A neutral value cannot express hue. Keep the user's position on the rail.
  if (!d) return { h: previous?.h ?? 0, s: v ? 0 : previous?.s ?? 0, v }
  const sector = v === r ? (g - b) / d : v === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: ((sector + 6) % 6) * 60, s: d / v, v }
}

function toHex({ h, s, v }: HSV) {
  return '#' + [5, 3, 1].map(offset => {
    const k = (offset + h / 60) % 6
    const value = v * (1 - s * clamp(Math.min(k, 4 - k)))
    return Math.round(value * 255).toString(16).padStart(2, '0')
  }).join('').toUpperCase()
}

const text = {
  en: { label: 'Custom color', area: 'Saturation and brightness', hue: 'Hue' },
  zh: { label: '自定义颜色', area: '饱和度与明度', hue: '色相' },
}

type Props = { locale: Locale; trigger: ReactElement; align?: 'start' | 'end'; value: string; onChange: (value: string) => void }

export function ColorPicker({ locale, value, trigger, align, onChange }: Props) {
  const t = text[locale]
  const hex = value.toUpperCase()
  const [color, setColor] = useState(() => fromHex(hex))
  const [draft, setDraft] = useState<string>()
  if (toHex(color) !== hex && valid.test(hex)) {
    setColor(fromHex(hex, color))
    setDraft(undefined)
  }

  function update(next: HSV) {
    setDraft(undefined)
    setColor(next)
    onChange(toHex(next))
  }

  function point(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    update({ h: color.h, s: clamp((event.clientX - rect.left) / rect.width), v: clamp(1 - (event.clientY - rect.top) / rect.height) })
  }

  return <Popover positionMethod="fixed" trigger={trigger} title={t.label} width={256} align={align} lang={locale}>
    <div className={styles.picker}>
      <div className={styles.area} tabIndex={0} role="slider" aria-label={t.area}
        aria-valuenow={Math.round(color.s * 100)} aria-valuetext={Math.round(color.s * 100) + '%, ' + Math.round(color.v * 100) + '%'}
        style={{ backgroundColor: `hsl(${color.h} 100% 50%)` }}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          point(e)
        }}
        onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) point(e) }}
        onKeyDown={e => {
          const step = e.shiftKey ? .1 : .01
          const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0
          const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0
          if (!dx && !dy) return
          e.preventDefault()
          update({ h: color.h, s: clamp(color.s + dx), v: clamp(color.v + dy) })
        }}>
        <span style={{ left: color.s * 100 + '%', top: (1 - color.v) * 100 + '%', backgroundColor: hex }} />
      </div>
      <input className={styles.hue} type="range" aria-label={t.hue} min={0} max={360}
        value={Math.round(color.h)} onChange={e => update({ ...color, h: e.target.valueAsNumber })} />
      <div className={styles.row}>
        <span style={{ backgroundColor: hex }} />
        <TextField label="HEX" hideLabel size="compact" className={styles.hex} maxLength={7} autoComplete="off"
          spellCheck={false} value={draft ?? hex} onChange={e => {
            const input = e.target.value
            const next = input.startsWith('#') ? input : '#' + input
            setDraft(input)
            if (valid.test(next)) {
              setColor(fromHex(next, color))
              onChange(next.toUpperCase())
            }
          }}
          onBlur={() => setDraft(undefined)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setDraft(undefined) } }} />
      </div>
    </div>
  </Popover>
}
