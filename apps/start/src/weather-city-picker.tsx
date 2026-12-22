import { ExternalLink } from '@gofurry/browser/external-links'
import { withRequestSignal } from '@gofurry/account/request-signal'
import { StartCombobox } from './ui/combobox'
import { useEffect, useId, useRef, useState } from 'react'
import { CrosshairIcon } from '@phosphor-icons/react/dist/csr/Crosshair'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { GlobeIcon } from '@phosphor-icons/react/dist/csr/Globe'
import { useIsPresent } from 'motion/react'
import { useStartPreferences } from './preferences'
import { useStartMessages } from './messages'
import styles from './weather.module.scss'

type City = { city_id: string; name: string; names: { zh: string; en: string }; admin: string; country_code: string }
function isCity(city: City | undefined): city is City {
  return !!city && /^[1-9]\d{0,11}$/.test(city.city_id) && typeof city.name === 'string' && typeof city.names?.zh === 'string' && typeof city.names?.en === 'string' && typeof city.admin === 'string' && /^[A-Z]{2}$/.test(city.country_code)
}

export function IPSource() {
  return <ExternalLink className={styles.sourceLink} href="https://db-ip.com/" target="_blank" rel="noreferrer">IP Geolocation by DB-IP</ExternalLink>
}

export function CitySource() {
  const m = useStartMessages().weather
  return <>{m.citySource} <ExternalLink className={styles.sourceLink} href="https://www.geonames.org" target="_blank" rel="noreferrer">GeoNames</ExternalLink>
    {' · '}<ExternalLink className={styles.sourceLink} href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</ExternalLink></>
}

export function WeatherCityPicker({ selected, active: enabled, locationSource, onSelect, onBack }: { selected: string | null; active: boolean; locationSource: 'ip' | 'manual'; onSelect: (id: string | null) => void; onBack: () => void }) {
  const { locale } = useStartPreferences()
  const m = useStartMessages().weather
  const [query, setQuery] = useState(''), [composing, setComposing] = useState(false)
  const [results, setResults] = useState<City[]>([])
  const [status, setStatus] = useState<'cityLoading' | 'cityUnavailable' | 'noCities'>()
  const [locating, setLocating] = useState(false), [locationStatus, setLocationStatus] = useState('')
  const present = useIsPresent()
  const device = useRef<{ version: number; controller?: AbortController; timer?: ReturnType<typeof setTimeout> }>({ version: 0 })
  const input = useRef<HTMLInputElement>(null), sequence = useRef(0)
  const hintId = useId()
  function cancelLocation() {
    ++device.current.version
    clearTimeout(device.current.timer)
    device.current.controller?.abort()
  }
  useEffect(() => {
    cancelLocation(); setLocating(false); setLocationStatus('')
    return cancelLocation
  }, [enabled, present, locale])
  function select(id: string | null) { cancelLocation(); onSelect(id) }
  function back() { cancelLocation(); onBack() }
  function locate() {
    if (locating) return
    cancelLocation(); setLocationStatus('')
    if (!window.isSecureContext || !navigator.geolocation) { setLocationStatus(m.locationUnsupported); return }
    const version = device.current.version
    const finish = (message: string) => {
      if (version !== device.current.version) return
      cancelLocation(); setLocating(false); setLocationStatus(message)
    }
    setLocating(true)
    // Native timeouts can exclude the permission prompt. Bound that wait too;
    // late native callbacks cannot change a subsequent manual selection.
    device.current.timer = setTimeout(() => finish(m.locationTimeout), 12000)
    try {
      navigator.geolocation.getCurrentPosition(position => {
        if (version !== device.current.version) return
        const { latitude, longitude } = position.coords
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) { finish(m.locationFailed); return }
        const controller = new AbortController(); device.current.controller = controller
        void (async () => {
          try {
            const value = await withRequestSignal([controller.signal], 3500, async signal => {
              const response = await fetch('/api/v1/start/cities/nearest', {
                method: 'POST', credentials: 'omit', redirect: 'error', headers: { 'Content-Type': 'application/json' },
                // City-level matching needs no precise device coordinates.
                body: JSON.stringify({ latitude: Math.round(latitude * 100) / 100, longitude: Math.round(longitude * 100) / 100 }),
                signal,
              })
              if (!response.ok || response.headers.get('x-gofurry-content-mode') !== 'SFW') {
                await response.body?.cancel()
                throw new Error('Unavailable')
              }
              return response.json() as Promise<{ state?: string; city?: City }>
            })
            if (version !== device.current.version) return
            if (value.state === 'unavailable') { finish(m.noNearbyCity); return }
            if (value.state !== 'ready' || !isCity(value.city)) throw new Error('Invalid city')
            finish(''); onSelect(value.city.city_id)
          } catch { finish(m.locationFailed) }
        })()
      }, error => finish(error.code === 1 ? m.locationDenied : error.code === 3 ? m.locationTimeout : m.locationFailed), {
        enableHighAccuracy: false, timeout: 8000, maximumAge: 60000,
      })
    } catch { finish(m.locationFailed) }
  }
  useEffect(() => { input.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => {
    const version = ++sequence.current, controller = new AbortController()
    const q = query.trim()
    setResults([]); setStatus(undefined)
    if (!q || composing || !enabled || !present) return () => controller.abort()
    setStatus('cityLoading')
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const value = await withRequestSignal([controller.signal], 4000, async signal => {
            const response = await fetch(`/api/v1/start/cities?q=${encodeURIComponent(q)}`, { credentials: 'omit', signal })
            if (!response.ok || response.headers.get('x-gofurry-content-mode') !== 'SFW') {
              await response.body?.cancel()
              throw new Error('Unavailable')
            }
            return response.json() as Promise<{ state?: string; cities?: City[] }>
          })
          if (!Array.isArray(value.cities) || value.cities.length > 10 || !value.cities.every(isCity)) throw new Error('Invalid cities')
          if (version === sequence.current) {
            setResults(value.cities)
            setStatus(value.state === 'unavailable' ? 'cityUnavailable' : value.cities.length ? undefined : 'noCities')
          }
        } catch { if (version === sequence.current && !controller.signal.aborted) setStatus('cityUnavailable') }
      })()
    }, 300)
    return () => { ++sequence.current; clearTimeout(timer); controller.abort() }
  }, [query, composing, enabled, present])
  return <div data-weather-city-picker onKeyDownCapture={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); back() }
  }}>
    <div className={styles.cityToolbar}>
      <button className={styles.cityAction} type="button" onClick={back}><ArrowLeftIcon size={14} aria-hidden="true" />{m.back}</button>
      <button className={styles.cityAction} type="button" aria-describedby={hintId} aria-busy={locating} disabled={locating} onClick={locate}><CrosshairIcon size={14} aria-hidden="true" />{m.locate}</button>
    </div>
    <p className={styles.note} id={hintId}>{m.locationHint}</p>
    <div className={styles.citySearch}>
      <StartCombobox label={m.citySearch} listLabel={m.cityResults} query={query} selected={selected}
        onQueryChange={value => { cancelLocation(); setLocating(false); setLocationStatus(''); setQuery(value) }}
        options={results.map(city => ({ value: city.city_id, label: city.names[locale] || city.name, description: `${city.admin} · ${city.country_code}` }))}
        onSelect={option => select(option.value)} loading={locating || status === 'cityLoading'}
        status={locating ? m.locating : locationStatus || (status && m[status])}
        inputProps={{ ref: input, maxLength: 80, onCompositionStart: () => setComposing(true), onCompositionEnd: () => setComposing(false) }} />
    </div>
    <button className={styles.cityAction} type="button" onClick={() => select(null)}><GlobeIcon size={16} aria-hidden="true" />{m.network}</button>
    <p className={styles.note}><CitySource />{locationSource === 'ip' && <> · <IPSource /></>}</p>
  </div>
}
