import { readContentConfirmation } from '../content-preference.server'
import type { Platform } from './search-platforms'

const restricted: readonly Platform[] = [
  { id: 'e621', category: 'furry', name: { en: 'e621', zh: 'e621' }, template: 'https://e621.net/posts?tags={kw}' },
  { id: 'yiffparty', category: 'furry', name: { en: 'YiffParty', zh: 'YiffParty' }, template: 'https://yiff-party.com/search/?q={kw}' },
]

export function previewSearchPlatforms() {
  return readContentConfirmation().enabled ? restricted : []
}
