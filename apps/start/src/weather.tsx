import { ExternalLink } from '@gofurry/browser/external-links'
import { withRequestSignal } from '@gofurry/account/request-signal'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Popover } from '@base-ui/react/popover'
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { MapPinIcon } from '@phosphor-icons/react/dist/csr/MapPin'
import { useStartPreferences } from './preferences'
import { useStartMotion } from './ui/motion'
import { useStartMessages } from './messages'
import { failedWeatherRefresh, parseWeather, safeAttributionURL, unavailableWeather, weatherRefreshAge, weatherTemperature, type WeatherData } from './weather-data'
import styles from './weather.module.scss'
import controls from './ui/controls.module.scss'
import { cx } from './styles/classes'
import { CitySource, IPSource, WeatherCityPicker } from './weather-city-picker'
import { WeatherIcon } from './weather-icon'

function useWeather() {
  const { locale, preview, cityId, setCityId } = useStartPreferences()
  const [data, setData] = useState<WeatherData>(() => ({ ...unavailableWeather, locationSource: cityId ? 'manual' : 'ip', cityId }))
  const [attempt, setAttempt] = useState(0)
  const [loading, setLoading] = useState(false)
  const generation = useRef(0)
  useEffect(() => {
    if (preview) return
    let controller: AbortController | undefined
    let lastSuccess = 0
    let pending = false
    const load = async () => {
      if (pending) return
      pending = true
      setLoading(true)
      controller = new AbortController()
      const request = ++generation.current
      try {
        const next = await withRequestSignal([controller.signal], 6000, async signal => {
          const response = await fetch(`/api/v1/start/weather?lang=${locale}${cityId ? `&city_id=${cityId}` : ''}`, {
            credentials: 'omit', redirect: 'error', signal,
          })
          if (!response.ok || response.headers.get('x-gofurry-content-mode') !== 'SFW') {
            await response.body?.cancel()
            throw new Error('Weather unavailable')
          }
          return parseWeather(await response.json())
        })
        if (next.locationSource !== (cityId ? 'manual' : 'ip') || next.cityId !== cityId) throw new Error('Location mismatch')
        if (generation.current === request) { lastSuccess = Date.now(); setData(next) }
      } catch {
        if (generation.current === request) setData(current => failedWeatherRefresh(current, Date.now()))
      } finally {
        pending = false
        if (generation.current === request) setLoading(false)
      }
    }
    const version = generation.current
    queueMicrotask(() => { if (version === generation.current) void load() })
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSuccess >= weatherRefreshAge) void load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      ++generation.current
      controller?.abort()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [locale, cityId, preview, attempt])
  const selectCity = (id: string | null) => {
    if (id === cityId) return
    ++generation.current
    setData({ ...unavailableWeather, locationSource: id ? 'manual' : 'ip', cityId: id })
    setCityId(id)
  }
  return { data, cityId, selectCity, loading, retry: () => setAttempt(value => value + 1) }
}

export function StartWeather({ open, setOpen, skipExit }: {
  open: boolean; setOpen: (open: boolean) => void; skipExit: boolean
}) {
  const { locale, preview } = useStartPreferences()
  const { weather: m, retry: retryLabel } = useStartMessages()
  const { data, cityId, selectCity, loading, retry } = useWeather()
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
  // A provider name/URL already visible on the source line needs no duplicate
  // row. Other actual targets remain inline, and required declarations stay intact.
  const attributionLinks = [...new Set(data.attributions.map(safeAttributionURL).filter((url): url is string => !!url && url !== 'https://www.qweather.com/' && url !== 'https://developer.qweather.com/attribution.html'))]
  const attributionText = data.attributions.filter(text => !safeAttributionURL(text) && !['qweather', '和风天气', '和风天气 / qweather'].includes(text.trim().toLowerCase()))
  return <Popover.Root open={open} onOpenChange={value => { setOpen(value); if (value) { setSelecting(false); setViewHeight(undefined); restoreCityFocus.current = false } }}>
    <div className={styles.summary}>
      <Popover.Trigger data-start-weather data-weather-state={data.state} aria-label={`${m.details}: ${label}`} className={cx(controls.header, styles.trigger)}>
        <span className={temperature ? styles.city : undefined}>{temperature ? city : m.title}</span>
        <WeatherIcon code={data.weather?.condition_code} />
        {temperature && <span className={styles.temperature}>{temperature}</span>}
      </Popover.Trigger>
      {!open && data.locationSource === 'ip' && data.city && <small><IPSource /></small>}
    </div>
    {!skipExit && <AnimatePresence>{open && <Popover.Portal keepMounted>
      <Popover.Positioner positionMethod="fixed" align="end" sideOffset={8} collisionPadding={16} className={styles.positioner}>
        <Popover.Popup data-start-weather-details ref={popup}
          onPointerDownCapture={() => { keyboard.current = false }}
          onKeyDownCapture={() => { keyboard.current = true }}
          className={styles.popup} render={<motion.div
          initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={transition}
        />}>
          <Popover.Title className={styles.title}>{selecting ? m.selectCity : city ?? m.title}</Popover.Title>
          <motion.div data-weather-views className={styles.views} initial={false} animate={{ height: viewHeight ?? 'auto' }} transition={transition}><AnimatePresence initial={false}>
          {selecting ? <WeatherView key="cities" onMeasure={setViewHeight}>
            <WeatherCityPicker selected={cityId} active={open} locationSource={data.locationSource} onBack={back} onSelect={id => { selectCity(id); back() }} />
          </WeatherView> : <WeatherView key="details" onMeasure={setViewHeight} onEnter={() => {
            if (!open || !restoreCityFocus.current) return
            // Leaving the text input can carry :focus-visible to a programmatically focused button.
            const target = keyboard.current ? cityButton : popup
            target.current?.focus({ preventScroll: true })
            restoreCityFocus.current = false
          }}>
          {data.weather ? <>
            <div className={styles.current}><WeatherIcon code={data.weather.condition_code} size={28} /><span>{temperature}</span></div>
            <Popover.Description className={styles.description}>{data.weather.condition_text}</Popover.Description>
            {data.state === 'stale' && <p className={styles.note}>{m.stale}</p>}
            <p className={styles.note}>{m.fetched} <time dateTime={data.weather.fetched_at}>{new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en', {
              month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
            }).format(new Date(data.weather.fetched_at))}</time></p>
          </> : <Popover.Description className={styles.description} aria-live="polite">{loading ? m.loading : m.unavailable}</Popover.Description>}
          <div className={styles.sources}>
            <p>{m.weatherSource} <ExternalLink href="https://www.qweather.com" target="_blank" rel="noreferrer">{m.provider}</ExternalLink>{attributionLinks.map(url => <span key={url}> · <ExternalLink href={url} target="_blank" rel="noreferrer">{new URL(url).hostname}</ExternalLink></span>)}</p>
            <p>{data.locationSource === 'ip' ? <IPSource /> : <CitySource />}</p>
            {attributionText.length > 0 && <ul>{attributionText.map((text,index) => <li key={`${index}:${text}`}>{text}</li>)}</ul>}
          </div>
          {!preview && data.state !== 'ready' && !loading && <button type="button" className={styles.cityAction} onClick={retry}>{retryLabel}</button>}
          <button ref={cityButton} type="button" className={styles.cityAction} onClick={() => setSelecting(true)}><MapPinIcon size={16} aria-hidden="true" />{m.selectCity}</button>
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
