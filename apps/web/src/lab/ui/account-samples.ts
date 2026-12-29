import { useEffect, useState } from 'react'
import type { Profile } from '../../account/profile'
import type { AvatarImages } from '../../account/avatar'
import type { AvatarFiles } from '../../main/ui/avatar/image'
import { sampleImage } from './avatar-samples'

export const sample: Profile = {
  uid: 83619274, display_name: 'Faolan Grey', avatar: null,
  membership: { product_tier: 'free', ecosystem_tier: 'none', effective_tier: 'free' },
  created_at: '2026-12-21T08:00:00Z', can_change_display_name: true, next_display_name_change_at: null,
}
export const cooldown = { can_change_display_name: false, next_display_name_change_at: '2027-01-20T08:00:00Z' }
export const longName = 'Northwind 雪原的旅人 🐾 Grey'
const broken = { small: 'data:image/webp,invalid', medium: 'data:image/webp,invalid', large: 'data:image/webp,invalid' }

export function useSampleURL(enabled = true) {
  const [url, setURL] = useState('')
  useEffect(() => {
    if (!enabled) { setURL(''); return }
    let active = true
    let url: string | undefined
    void sampleImage('square').then(blob => {
      if (active && blob) {
        url = URL.createObjectURL(blob)
        setURL(url)
      }
    })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [enabled])
  return url
}

export function usePreviewAvatar(mode: string, files?: AvatarFiles | null) {
  const url = useSampleURL(mode === 'custom' && !files)
  const [avatar, setAvatar] = useState<AvatarImages | null>(null)
  useEffect(() => {
    if (!files) { setAvatar(null); return }
    const images = { small: URL.createObjectURL(files.small), medium: URL.createObjectURL(files.medium), large: URL.createObjectURL(files.large) }
    setAvatar(images)
    return () => Object.values(images).forEach(value => URL.revokeObjectURL(value))
  }, [files])
  if (files) return avatar
  if (mode === 'broken') return broken
  return mode === 'custom' && url ? { small: url, medium: url, large: url } : null
}
