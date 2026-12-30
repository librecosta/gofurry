import { WeatherCityPicker } from './weather-city-picker'
import { restoreFocus } from './desktop-input'
import { age, savedWeather, weatherKey, weatherSource } from './weather-snapshot'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Popover } from '@base-ui/react/popover'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { toolbarPlacement, useStartPreferences } from './preferences'
import { useStartMotion } from './ui/motion'
import { useStartMessages } from './messages'
import { failedWeatherRefresh, unavailableWeather, weatherRefreshAge, weatherTemperature, weatherTime, type WeatherData } from './weather-data'
import styles from './weather.module.scss'
import controls from './ui/controls.module.scss'
import { cx } from './styles/classes'
import { WeatherIcon } from './weather-icon'

function useWeather() {
  const { locale, preview, cityId, setCityId } = useStartPreferences()
  const key = weatherKey(locale, cityId)
  const [result, setResult] = useState(() => ({ key, data: preview ? undefined : savedWeather(key) }))
  const [attempt, setAttempt] = useState(0)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (preview) return
    const source = weatherSource(locale, cityId)
    let current = savedWeather(key)
    let active = true, pending = false
    let timer: ReturnType<typeof setTimeout>
    const refresh = async () => {
      if (!active) return
      if (current?.weather && age(current) >= 3600000) {
        current = failedWeatherRefresh(current, Date.now())
        setResult({ key, data: current })
      }
      if (pending || document.hidden) return
      clearTimeout(timer)
      if (current?.state === 'ready' && age(current) < weatherRefreshAge) {
        setResult({ key, data: current })
        timer = setTimeout(refresh, weatherRefreshAge - age(current))
        return
      }
      pending = true
      setLoading(true)
      if (current?.weather) timer = setTimeout(refresh, 3600000 - age(current))
      try { current = await source.load() }
      catch { if (current) current = failedWeatherRefresh(current, Date.now()) }
      if (!active) return
      clearTimeout(timer)
      setResult({ key, data: current })
      pending = false
      setLoading(false)
      const next = current?.state === 'ready' ? weatherRefreshAge - age(current) : weatherRefreshAge
      timer = setTimeout(refresh, current?.weather ? Math.min(next, 3600000 - age(current)) : next)
    }
    queueMicrotask(refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      active = false
      clearTimeout(timer)
      source.close()
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [locale, cityId, key, preview, attempt])
  const data: WeatherData = (result.key === key && result.data) || { ...unavailableWeather, locationSource: cityId ? 'manual' : 'ip', cityId }
  return { data, cityId, selectCity: setCityId, loading, retry: () => setAttempt(value => value + 1) }
}

export function StartWeather({ open, setOpen, skipExit, sample }: {
  open: boolean; setOpen: (open: boolean) => void; skipExit: boolean; sample?: WeatherData
}) {
  const { locale, preview, toolbarPosition } = useStartPreferences()
  const placement = toolbarPlacement(toolbarPosition)
  const offset = placement.side === 'top' ? 4 : -4
  const { weather: m, retry: retryLabel } = useStartMessages()
  const { data: live, cityId, selectCity, loading, retry } = useWeather()
  const data = preview && sample ? sample : live
  const updated = data.weather && weatherTime(data.weather.fetched_at, locale)
  const [selecting, setSelecting] = useState(false)
  const [viewHeight, setViewHeight] = useState<number>()
  const cityButton = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const keyboard = useRef(false)
  const restoreCityFocus = useRef(false)
  const transition = useStartMotion()
  const city = data.city?.[locale]
  const temperature = data.weather ? weatherTemperature(data.weather.temperature_c, locale) : null
  const label = temperature ? `${city}, ${data.weather!.condition_text}, ${temperature}` : m.unavailable
  const back = () => { restoreCityFocus.current = true; setSelecting(false) }
  return <Popover.Root open={open} onOpenChange={value => { setOpen(value); if (value) { setSelecting(false); setViewHeight(undefined); restoreCityFocus.current = false } }}>
    <div className={styles.summary}>
      <Popover.Trigger data-start-weather data-weather-state={data.state} aria-label={`${m.details}: ${label}`} className={cx(controls.header, styles.trigger)}>
        <span className={temperature ? styles.city : undefined}>{temperature ? city : m.title}</span>
        <WeatherIcon code={data.weather?.condition_code} />
        {temperature && <span className={styles.temperature}>{temperature}</span>}
      </Popover.Trigger>
    </div>
    {!skipExit && <AnimatePresence>{open && <Popover.Portal keepMounted>
      <Popover.Positioner positionMethod="fixed" {...placement} sideOffset={8} collisionPadding={16} className={styles.positioner}>
        <Popover.Popup data-start-weather-details finalFocus={() => restoreFocus()} ref={popup}
          onPointerDownCapture={() => { keyboard.current = false }}
          onKeyDownCapture={event => {
            if (['Escape', 'Tab', 'Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) keyboard.current = true
          }}
          className={styles.popup} render={<motion.div
          initial={{ opacity: 0, y: offset }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: offset }} transition={transition}
        />}>
          <Popover.Title className={styles.srOnly}>{selecting ? m.selectCity : city ?? m.title}</Popover.Title>
          <motion.div data-weather-views className={styles.views} initial={false} animate={{ height: viewHeight ?? 'auto' }} transition={transition}><AnimatePresence initial={false}>
          {selecting ? <WeatherView key="cities" onMeasure={setViewHeight}>
            <h3 className={styles.title}>{m.selectCity}</h3>
            <WeatherCityPicker selected={cityId} active={open} onBack={back} onSelect={id => { selectCity(id); back() }} />
          </WeatherView> : <WeatherView key="details" onMeasure={setViewHeight} onEnter={() => {
            if (!open || !restoreCityFocus.current) return
            // Leaving the text input can carry :focus-visible to a programmatically focused button.
            const target = keyboard.current ? cityButton : popup
            target.current?.focus({ preventScroll: true })
            restoreCityFocus.current = false
          }}>
            <div className={styles.details}>
              <div>
                <button ref={cityButton} type="button" aria-label={m.selectCity} className={cx(styles.cityAction, styles.switchCity)}
                  onClick={() => setSelecting(true)}>
                  <span>{city ?? m.selectCity}</span><CaretDownIcon size={13} aria-hidden="true" />
                </button>
                {data.weather && updated ? <>
                  <div className={styles.current}>{temperature}</div>
                  <Popover.Description className={styles.description}>
                    {data.weather.condition_text} · <time dateTime={data.weather.fetched_at}>{updated.today && m.updated + ' '}{updated.text}</time>
                  </Popover.Description>
                  {data.state === 'stale' && <p className={styles.note}>{m.stale}</p>}
                </> : <Popover.Description className={styles.description} aria-live="polite">{loading ? m.loading : m.unavailable}</Popover.Description>}
                {!preview && data.state !== 'ready' && !loading && <button type="button" className={styles.cityAction} onClick={retry}>{retryLabel}</button>}
              </div>
              <WeatherIcon code={data.weather?.condition_code} size={48} />
            </div>
          </WeatherView>}
          </AnimatePresence></motion.div>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>}</AnimatePresence>}
  </Popover.Root>
}

// Measure only the active view. The grid still overlaps both crossfade layers,
// but removing the taller exiting layer must not snap the container's height.
function WeatherView({ children, onMeasure, onEnter }: { children: ReactNode; onMeasure: (height: number) => void; onEnter?: () => void }) {
  const present = useIsPresent()
  const transition = useStartMotion()
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!present) return
    const view = ref.current!
    const measure = () => onMeasure(view.getBoundingClientRect().height)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(view)
    return () => observer.disconnect()
  }, [present, onMeasure])
  useEffect(() => { if (present) onEnter?.() }, [present, onEnter])
  return <motion.div ref={ref} data-weather-view className={styles.view} inert={!present} aria-hidden={!present || undefined}
    initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 4 }} transition={transition}>
    {children}
  </motion.div>
}
