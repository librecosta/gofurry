import { useEffect, useId, useRef, useState } from 'react'
import { init, use, type EChartsType, type ComposeOption } from 'echarts/core'
import { LineChart, type LineSeriesOption } from 'echarts/charts'
import { GridComponent, TooltipComponent, type GridComponentOption, type TooltipComponentOption } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import styles from './time-series-chart.module.scss'

use([LineChart, GridComponent, TooltipComponent, CanvasRenderer])

type ChartOption = ComposeOption<LineSeriesOption | GridComponentOption | TooltipComponentOption>
type Track = { name: string; color: '--brand-ink' | '--link'; values: (number | null)[]; dashed?: boolean; step?: 'end' }

export function TimeSeriesChart({ title, dates, tracks, formatDate, describe, formatValue, keyboardHint, missing }: {
  title: string; dates: number[]; tracks: Track[]; formatDate: (timestamp: number) => string
  describe: (timestamp: number) => string[]; formatValue: (value: number) => string; keyboardHint: string; missing: string
}) {
  const mount = useRef<HTMLDivElement>(null)
  const instance = useRef<EChartsType>(null)
  const hint = useId()
  const [selected, setSelected] = useState<number>()
  const [theme, setTheme] = useState(0)
  const observed = dates.filter((_, i) => tracks.some(track => track.values[i] != null))

  const hasObservations = observed.length > 0

  useEffect(() => {
    const element = mount.current
    if (!element) return
    const chart = init(element, undefined, { renderer: 'canvas' })
    instance.current = chart
    const resize = new ResizeObserver(() => chart.resize())
    resize.observe(element)
    const appearance = new MutationObserver(() => setTheme(value => value + 1))
    appearance.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      resize.disconnect()
      appearance.disconnect()
      chart.dispose()
      instance.current = null
    }
  }, [hasObservations])

  useEffect(() => {
    const element = mount.current
    const chart = instance.current
    if (!element || !chart || !dates.length) return
    const palette = getComputedStyle(element)
    const token = (name: string) => palette.getPropertyValue(name).trim()
    const muted = token('--text-secondary')
    const divide = token('--divider')
    const option: ChartOption = {
      animation: false, useUTC: true,
      grid: { top: 14, bottom: 4, left: 3, right: 13, containLabel: true },
      xAxis: { type: 'time', min: dates[0], max: dates.at(-1), splitNumber: dates.length <= 7 ? 3 : 5,
        minInterval: 86400000,
        axisLabel: { color: muted, hideOverlap: true, formatter: formatDate }, axisTick: { show: false },
        axisLine: { lineStyle: { color: divide } }, splitLine: { show: false } },
      yAxis: { type: 'value', min: 0, splitNumber: 4,
        axisLabel: { color: muted, formatter: formatValue },
        splitLine: { lineStyle: { color: divide, type: 'dashed' } } },
      tooltip: {
        trigger: 'axis', triggerOn: 'mousemove|click|mousewheel', confine: true, renderMode: 'richText',
        padding: [8, 11], backgroundColor: token('--floating'), borderColor: divide, borderWidth: 1,
        textStyle: { color: token('--text'), fontFamily: palette.fontFamily, fontSize: 12, lineHeight: 20 },
        axisPointer: { type: 'line', snap: true, lineStyle: { color: muted, type: 'dashed' } },
        formatter: raw => {
          const first = Array.isArray(raw) ? raw[0] : raw
          const time = dates[first?.dataIndex]
          return time === undefined ? '' : describe(time).filter(Boolean).join('\n')
        },
      },
      series: tracks.map(track => ({
        type: 'line', name: track.name, step: track.step, smooth: false, connectNulls: false,
        showSymbol: true, symbol: 'circle', color: token(track.color),
        lineStyle: { color: token(track.color), width: 2, type: track.dashed ? 'dashed' : 'solid' },
        data: dates.map((time, i) => ({ value: [time, track.values[i]], symbolSize:
          track.values[i] != null && track.values[i - 1] == null && track.values[i + 1] == null ? 5 : 0 })),
      })),
    }
    chart.setOption(option, { notMerge: true })
  }, [theme, dates, tracks, formatDate, describe, formatValue])

  const focusedDate = observed.includes(selected ?? NaN) ? selected : undefined
  if (!observed.length) return <p className={styles.missing}>{missing}</p>
  return <div className={styles.chart}>
    <div ref={mount} className={styles.canvas} data-time-series role="img" aria-label={title}
      aria-describedby={hint} tabIndex={0} onBlur={() => {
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
        setSelected(time)
        instance.current?.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: dates.indexOf(time) })
      }} />
    <span id={hint} className={styles.accessible}>{keyboardHint}</span>
    <span aria-live="polite" className={styles.accessible}>{focusedDate === undefined ? '' : describe(focusedDate).filter(Boolean).join('. ')}</span>
    {tracks.length > 1 && <ul className={styles.legend}>
      {tracks.map(track => <li key={track.name}><span aria-hidden="true" data-dashed={track.dashed || undefined}
        style={{ color: 'var(' + track.color + ')' }} />{track.name}</li>)}
    </ul>}
  </div>
}
