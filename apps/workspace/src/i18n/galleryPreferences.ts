import { createContext, useContext, useEffect, useState } from 'react'
import { read, save } from './preferences'

export const imageSorts = [
  'newest',
  'oldest',
  'taken_desc',
  'taken_asc',
  'name_asc',
  'name_desc',
  'size_desc',
  'size_asc',
] as const
export const folderSorts = ['custom', 'name_asc', 'name_desc'] as const
export const pageSizes = [24, 48, 96] as const
const choices = {
  browseMode: ['continuous', 'pagination'],
  pageSize: pageSizes,
  view: ['grid', 'list'],
  thumbnailSize: ['small', 'medium', 'large'],
  folderSort: folderSorts,
  imageSort: imageSorts,
  privacy: ['keep', 'location', 'clear'],
  playback: ['manual', 'hover'],
} as const
export type GalleryOptions = { [K in keyof typeof choices]: (typeof choices)[K][number] }
const defaults: GalleryOptions = {
  browseMode: 'pagination',
  pageSize: 48,
  view: 'grid',
  thumbnailSize: 'medium',
  folderSort: 'custom',
  imageSort: 'newest',
  privacy: 'keep',
  playback: 'manual',
}
const keys = Object.keys(defaults) as (keyof GalleryOptions)[]
const prefix = 'gofurry.workspace.gallery.'

// The old shared privacy key has no reliable owner. Never import it.
function storageKey(key: keyof GalleryOptions, uid?: number) {
  if (key !== 'privacy') return prefix + key
  return uid && Number.isSafeInteger(uid) && uid > 0 ? prefix + 'privacy.v1.' + uid : undefined
}

function load(key: keyof GalleryOptions, uid?: number) {
  const name = storageKey(key, uid)
  const raw = name && read(name)
  return choices[key].find(option => String(option) === raw) ?? defaults[key]
}

function initial(uid?: number) {
  return Object.fromEntries(keys.map(key => [key, load(key, uid)])) as GalleryOptions
}

export function useDeviceGallery(uid?: number) {
  const [options, set] = useState(() => initial(uid))
  const [owner, setOwner] = useState(uid)
  // Switch before rendering the next session, retaining device-only layout choices.
  if (owner !== uid) {
    setOwner(uid)
    set({ ...options, privacy: load('privacy', uid) as GalleryOptions['privacy'] })
  }
  useEffect(() => {
    const key = storageKey('privacy', uid)
    if (!key) return
    const sync = (event: StorageEvent) => {
      if (event.key === key) set(old => ({ ...old, privacy: load('privacy', uid) as GalleryOptions['privacy'] }))
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [uid])
  function update<K extends keyof GalleryOptions>(key: K, value: GalleryOptions[K]) {
    const name = storageKey(key, uid)
    if (!name || !choices[key].some(item => item === value)) return
    save(name, String(value))
    set(old => ({ ...old, [key]: value }))
  }
  function restore() {
    for (const key of keys) {
      const name = storageKey(key, uid)
      if (name) save(name, String(defaults[key]))
    }
    set(defaults)
  }
  return { ...options, update, restore, isDefault: keys.every(k => options[k] === defaults[k]) }
}
export const GalleryPreferences = createContext<ReturnType<typeof useDeviceGallery> | null>(null)
export function useGalleryPreferences() {
  const value = useContext(GalleryPreferences)
  if (!value) throw new Error('Missing Workspace preferences')
  return value
}
