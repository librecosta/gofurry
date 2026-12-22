import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { color, init, use, type EChartsType, type ComposeOption } from 'echarts/core'
import { LineChart, type LineSeriesOption } from 'echarts/charts'
import { GridComponent, TooltipComponent, type GridComponentOption, type TooltipComponentOption } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { animate } from 'motion/react'
import styles from './time-series-chart.module.scss'

use([LineChart, GridComponent, TooltipComponent, CanvasRenderer])

type ChartOption = ComposeOption<LineSeriesOption | GridComponentOption | TooltipComponentOption>
type SeriesColor = 'blue' | 'gold' | 'amber'
type Track = { id: string; name: string; color: SeriesColor; values: (number | null)[]; width: number; area?: boolean; step?: 'end' }
type Reading = { date: string; rows: { label: string; value: string; color?: SeriesColor }[] }

function chartTooltip({ date, rows }: Reading) {
  const content = document.createElement('div')
  content.className = styles.tooltipContent
  content.setAttribute('aria-hidden', 'true')
  const heading = document.createElement('strong')
  heading.textContent = date
  content.append(heading)
  for (const row of rows) {
    const label = document.createElement('span')
    label.className = styles.tooltipLabel
    if (row.color) {
      const marker = document.createElement('i')
      marker.dataset.color = row.color
      label.append(marker)
    }
    label.append(row.label)
    const number = document.createElement('span')
    number.className = styles.tooltipValue
    number.textContent = row.value
    content.append(label, number)
  }
  return content
}

export function TimeSeriesChart({ title, scope, dates, tracks, formatDate, describe, formatValue, keyboardHint, missing, placeholder, countValues, legendPosition }: {
  title: string; scope: string; dates: number[]; tracks: Track[]; formatDate: (timestamp: number) => string
  describe: (timestamp: number) => Reading; formatValue: (value: number) => string
  keyboardHint: string; missing: string; placeholder?: ReactNode; countValues?: boolean; legendPosition?: 'after'
}) {
  const mount = useRef<HTMLDivElement>(null)
  const instance = useRef<EChartsType>(null)
  const lastDomain = useRef<string>(undefined)
  const hint = useId()
  const [selected, setSelected] = useState<number>()
  const [appearance, setAppearance] = useState(0)
  const [tickCount, setTickCount] = useState(4)
  const observed = dates.filter((_, i) => tracks.some(track => track.values[i] != null))
  const available = observed.length > 0 && !placeholder

  useEffect(() => {
    const element = mount.current
    if (!element) return
    const chart = init(element, undefined, { renderer: 'canvas' })
    instance.current = chart
    const resize = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      setTickCount(Math.max(2, Math.min(8, Math.floor((width - 36) / 100))))
      chart.resize()
    })
    resize.observe(element)
    const updateAppearance = () => setAppearance(value => value + 1)
    const theme = new MutationObserver(updateAppearance)
    theme.observe(document.documentElement, { attributeFilter: ['data-theme-preference'] })
    const preview = element.closest('[data-main-preview-theme]')
    if (preview) theme.observe(preview, { attributeFilter: ['data-main-preview-theme'] })
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    systemTheme.addEventListener('change', updateAppearance)
    motion.addEventListener('change', updateAppearance)
    return () => {
      resize.disconnect()
      theme.disconnect()
      systemTheme.removeEventListener('change', updateAppearance)
      motion.removeEventListener('change', updateAppearance)
      chart.dispose()
      instance.current = null
      lastDomain.current = undefined
    }
  }, [])

  useEffect(() => {
    const element = mount.current
    const chart = instance.current
    if (!element || !chart || !available) {
      chart?.dispatchAction({ type: 'hideTip' })
      return
    }
    const domain = [scope, dates[0], dates[dates.length - 1]].join('/')
    const changedDomain = lastDomain.current !== undefined && lastDomain.current !== domain
    lastDomain.current = domain
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const palette = getComputedStyle(element)
    const token = (name: string) => palette.getPropertyValue(name).trim()
    const foreground = token('--text-secondary')
    const grid = token('--chart-grid')
    const axisLabel = { color: foreground, fontFamily: palette.fontFamily, fontSize: 12, hideOverlap: true, margin: 9 }
    const labelCount = Math.min(tickCount, dates.length)
    const dateLabels = labelCount > 1 ? Array.from({ length: labelCount }, (_, i) =>
      dates[Math.round(i * (dates.length - 1) / (labelCount - 1))]) : dates
    const option: ChartOption = {
      animation: !reduced, animationDuration: 460, animationEasing: 'cubicOut',
      animationDurationUpdate: changedDomain ? 0 : 210, animationEasingUpdate: 'cubicOut',
      useUTC: true,
      grid: { top: 12, bottom: 6, left: 3, right: 12, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
      xAxis: { type: 'time', min: dates[0], max: dates[dates.length - 1],
        axisLabel: { ...axisLabel, formatter: formatDate, customValues: dateLabels }, axisTick: { show: false },
        axisLine: { lineStyle: { color: grid } }, splitLine: { show: false } },
      yAxis: { type: 'value', min: 0, splitNumber: tickCount < 4 ? 4 : 5,
        minInterval: countValues ? 1 : undefined,
        axisLabel: { ...axisLabel, formatter: formatValue },
        splitLine: { lineStyle: { color: grid, width: 1 } } },
      tooltip: {
        trigger: 'axis', triggerOn: 'mousemove|click|mousewheel', confine: true, renderMode: 'html',
        className: styles.tooltip, padding: [10, 12], backgroundColor: token('--floating'),
        borderColor: token('--divider'), borderWidth: 1, transitionDuration: reduced ? 0 : 0.12,
        textStyle: { color: token('--text'), fontFamily: palette.fontFamily, fontSize: 12 },
        axisPointer: { type: 'line', snap: true, lineStyle: { color: foreground, opacity: 0.38, width: 1, type: 'solid' } },
        formatter: raw => {
          const first = Array.isArray(raw) ? raw[0] : raw
          const time = dates[first?.dataIndex]
          return time === undefined ? '' : chartTooltip(describe(time))
        },
      },
      series: tracks.map(track => {
        const ink = token('--chart-' + track.color)
        return {
          id: track.id, type: 'line', name: track.name, step: track.step, smooth: false, connectNulls: false,
          showSymbol: true, symbol: 'circle', symbolSize: 7, color: ink,
          lineStyle: { color: ink, width: track.width },
          itemStyle: { color: ink, borderColor: token('--floating'), borderWidth: 1.5 },
          emphasis: { scale: false, lineStyle: { width: track.width }, itemStyle: { opacity: 1 } },
          areaStyle: track.area ? { origin: 'start', opacity: 1, color: {
            type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [{ offset: 0, color: color.modifyAlpha(ink, 0.24) }, { offset: 1, color: color.modifyAlpha(ink, 0.025) }],
          } } : undefined,
          data: dates.map((time, i) => ({ id: String(time), value: [time, track.values[i]],
            itemStyle: { opacity: track.values[i] != null && track.values[i - 1] == null && track.values[i + 1] == null ? 1 : 0 } })),
        }
      }),
    }
    chart.setOption(option)
    if (changedDomain && !reduced) {
      const fade = animate(element, { opacity: [0.48, 1] }, { duration: 0.23, ease: 'easeOut' })
      return () => { fade.stop(); element.style.removeProperty('opacity') }
    }
  }, [available, appearance, tickCount, scope, dates, tracks, formatDate, describe, formatValue, countValues])

  const focusedDate = available && observed.includes(selected ?? NaN) ? selected : undefined
  const reading = focusedDate === undefined ? undefined : describe(focusedDate)
  return <div className={styles.chart} data-legend={legendPosition}>
    {(tracks.length > 1 || legendPosition === 'after') && <ul className={styles.legend}>
      {tracks.map(track => <li key={track.id}><span aria-hidden="true" data-color={track.color}
        style={{ height: track.width }} />{track.name}</li>)}
    </ul>}
    <div className={styles.plot}>
      <div ref={mount} className={styles.canvas} data-time-series data-available={available} role="img" aria-label={title}
        aria-hidden={!available || undefined} aria-describedby={hint} tabIndex={available ? 0 : -1} onBlur={() => {
          setSelected(undefined)
          instance.current?.dispatchAction({ type: 'hideTip' })
        }} onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'].includes(event.key)) return
          if (event.key === 'Escape') {
            setSelected(undefined)
            instance.current?.dispatchAction({ type: 'hideTip' })
            return
          }
          event.preventDefault()
          const index = focusedDate === undefined ? -1 : observed.indexOf(focusedDate)
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? observed.length - 1
            : Math.min(observed.length - 1, Math.max(0, index + (event.key === 'ArrowRight' ? 1 : -1)))
          const time = observed[next]
          const dataIndex = dates.indexOf(time)
          setSelected(time)
          instance.current?.dispatchAction({ type: 'showTip', seriesIndex: tracks.findIndex(track => track.values[dataIndex] != null), dataIndex })
        }} />
      {!available && <div className={styles.placeholder}>{placeholder ?? missing}</div>}
    </div>
    <span id={hint} className={styles.accessible}>{keyboardHint}</span>
    <span aria-live="polite" className={styles.accessible}>
      {reading && [reading.date, ...reading.rows.map(row => row.label + ' ' + row.value)].join('. ')}
    </span>
  </div>
}
