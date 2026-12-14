import { getRequestUrl } from '@tanstack/react-start/server'
import { isLoopbackHostname, webConfig } from '../web-config.server'
import type { Platform } from './search-platforms'

const restricted: readonly Platform[] = [
  { id: 'e621', category: 'furry', name: { en: 'e621', zh: 'e621' }, template: 'https://e621.net/posts?tags={kw}' },
  { id: 'yiffparty', category: 'furry', name: { en: 'YiffParty', zh: 'YiffParty' }, template: 'https://yiff-party.com/search/?q={kw}' },
]

export function previewSearchPlatforms() {
  const { public_origin, api_origin } = webConfig()
  const request = getRequestUrl({ xForwardedHost: false, xForwardedProto: false })
  return public_origin && [new URL(public_origin), new URL(api_origin), request].every(url => isLoopbackHostname(url.hostname))
    ? restricted : []
}
