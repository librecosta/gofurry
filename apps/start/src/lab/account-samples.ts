import { useEffect, useState } from 'react'
import type { Profile } from '@gofurry/account/profile'
import { sampleImage } from './avatar-samples'

export const sample: Profile = {
  uid: 83619274, display_name: 'Faolan Grey', avatar: null,
  membership: { product_tier: 'free', ecosystem_tier: 'none', effective_tier: 'free' },
  created_at: '2026-12-21T08:00:00Z', can_change_display_name: true, next_display_name_change_at: null,
}
export const longName = 'Northwind 雪原的旅人 🐾 Grey'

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
