import { createContext, useContext, useState } from 'react'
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
  browseMode: 'continuous',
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

function initial() {
  return Object.fromEntries(
    keys.map(key => {
      const raw = read(prefix + key)
      return [key, choices[key].find(option => String(option) === raw) ?? defaults[key]]
    }),
  ) as GalleryOptions
}

export function useDeviceGallery() {
  const [options, set] = useState(initial)
  function update<K extends keyof GalleryOptions>(key: K, value: GalleryOptions[K]) {
    if (!choices[key].some(item => item === value)) return
    save(prefix + key, String(value))
    set(old => ({ ...old, [key]: value }))
  }
  function restore() {
    for (const key of keys) save(prefix + key, String(defaults[key]))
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
