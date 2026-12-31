import { withRequestSignal } from '@gofurry/account/request-signal'
import { parseWeather, weatherRefreshAge, type WeatherData } from './weather-data'

const storageKey = 'gofurry.start.weather.qweather.v1'
const hour = 60 * 60 * 1000
type Entry = { key: string; data: WeatherData }

function entries(): Entry[] {
  try {
    const rows = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(rows) ? rows.slice(0, 3) : []
  } catch { return [] }
}

export function age(data: WeatherData) {
  return data.weather ? Date.now() - Date.parse(data.weather.fetched_at) : Infinity
}

// Revalidate both persistent and peer data through the API's display-only parser.
function snapshot(key: string, row?: Entry) {
  try {
    if (row?.key !== key) return
    const d = row.data
    const data = parseWeather({ state: d.state, location: { city: d.city }, weather: d.weather,
      location_source: d.locationSource, city_id: d.cityId, attribution: { weather_attributions: [] } })
    if (!/^(zh|en):(?:ip|[1-9]\d{0,11})$/.test(key) || key !== weatherKey(key.split(':')[0], data.cityId) || age(data) < 0 || age(data) >= hour) return
    if (age(data) >= weatherRefreshAge) data.state = 'stale'
    return data
  } catch { return }
}

export function weatherKey(locale: string, cityId: string | null) {
  return locale + ':' + (cityId ?? 'ip')
}

export function savedWeather(key: string) {
  return key.endsWith(':ip') ? undefined : snapshot(key, entries().find(row => row?.key === key))
}

export function weatherSource(locale: string, cityId: string | null) {
  const key = weatherKey(locale, cityId)
  const controller = new AbortController()
  const { signal } = controller
  let latest = savedWeather(key)
  let channel: BroadcastChannel | undefined
  let notify: (() => void) | undefined
  try { channel = new BroadcastChannel(storageKey + ':' + key) } catch { /* storage isolation */ }
  if (channel) channel.onmessage = event => {
    if (event.data === 'read') {
      if (latest?.state === 'ready' && age(latest) < weatherRefreshAge) channel?.postMessage({ key, data: latest })
    } else {
      const peer = snapshot(key, event.data)
      if (peer?.state === 'ready' && (!latest || age(peer) < age(latest))) { latest = peer; notify?.() }
    }
  }

  async function load() {
    // Recheck after the previous tab has released its lock. IP results live only in open tabs.
    const saved = savedWeather(key)
    if (saved && (!latest || age(saved) < age(latest))) latest = saved
    if (!cityId && channel && (!latest || age(latest) >= weatherRefreshAge)) {
      await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, 40)
        notify = () => { clearTimeout(timer); resolve() }
        channel?.postMessage('read')
      })
      notify = undefined
    }
    signal.throwIfAborted()
    if (latest?.state === 'ready' && age(latest) >= 0 && age(latest) < weatherRefreshAge) return latest
    const next = await withRequestSignal([signal], 6000, async signal => {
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
    signal.throwIfAborted()
    if (!next.weather) {
      if (latest && age(latest) < hour) throw new Error('Weather unavailable')
      return next
    }
    const data = snapshot(key, { key, data: next })
    if (!data) throw new Error('Invalid observation time')
    latest = data
    if (cityId) {
      try {
        const rest = entries().filter(row => row?.key !== key && typeof row?.key === 'string' && !row.key.endsWith(':ip'))
          .map(row => ({ key: row.key, data: snapshot(row.key, row) })).filter(row => row.data)
        localStorage.setItem(storageKey, JSON.stringify([{ key, data }, ...rest].slice(0, 3)))
      } catch { /* storage is optional */ }
    }
    channel?.postMessage({ key, data })
    return data
  }
  return {
    load: () => navigator.locks ? navigator.locks.request(storageKey + ':' + key, { signal }, load) : load(),
    close() { controller.abort(); channel?.close() },
  }
}
