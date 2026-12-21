import { readFileSync } from 'node:fs'
import { isIP, SocketAddress } from 'node:net'
import { load } from 'js-yaml'

type WebConfig = {
  api_origin: string
  public_origin?: string
  web_read_token: string
  nsfw_confirmation_key: string
  trusted_proxies: readonly string[]
}

let config: Readonly<WebConfig> | undefined

export function isLoopbackHostname(hostname: string) {
  return (isIP(hostname) === 4 && hostname.startsWith('127.')) || hostname === '[::1]' || hostname === 'localhost'
}

function key(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value) ||
      Buffer.from(value, 'base64url').toString('base64url') !== value) throw new Error()
  return value
}

function origin(raw: unknown): string {
  if (typeof raw !== 'string' || !/^https?:\/\/[^/?#\\\s]+\/?$/.test(raw)) throw new Error()
  const url = new URL(raw)
  if (!url.hostname || url.username || url.password) throw new Error()
  return url.origin
}

export function readClientIP(value: string | null | undefined): string | undefined {
  if (!value || value.includes('%')) return undefined
  const family = isIP(value)
  if (family === 4) return value
  if (family === 6) {
    const address = new SocketAddress({ address: value, family: 'ipv6' }).address
    return address.startsWith('::ffff:') ? address.slice(7) : address
  }
}

export const devReadClientHeader = 'x-gofurry-dev-read-client'

export function catalogVisitor(peerAddress: string | undefined, forwarded: string | null | undefined) {
  const peer = readClientIP(peerAddress)
  return peer && webConfig().trusted_proxies.includes(peer) ? readClientIP(forwarded) : peer
}

export function webConfig(): Readonly<WebConfig> {
  if (config) return config
  const path = process.env.GOFURRY_WEB_CONFIG_FILE
  if (!path) throw new Error('Set GOFURRY_WEB_CONFIG_FILE to an explicit Web YAML path')
  try {
    const data: unknown = load(readFileSync(path, 'utf8'))
    if (!data || typeof data !== 'object' || Array.isArray(data) ||
        Object.keys(data).some(key => !['api_origin', 'public_origin', 'web_read_token', 'nsfw_confirmation_key', 'trusted_proxies'].includes(key))) throw new Error()
    const { api_origin, public_origin, web_read_token, nsfw_confirmation_key, trusted_proxies = [] } = data as Partial<WebConfig>
    if (!Array.isArray(trusted_proxies) || web_read_token === nsfw_confirmation_key) throw new Error()
    const api = origin(api_origin)
    const site = public_origin === undefined ? undefined : origin(public_origin)
    if (!site && (!isLoopbackHostname(new URL(api).hostname) || trusted_proxies.length)) throw new Error()
    if (site && !site.startsWith('https://') && !isLoopbackHostname(new URL(site).hostname)) throw new Error()
    config = Object.freeze({
      api_origin: api,
      public_origin: site,
      web_read_token: key(web_read_token),
      nsfw_confirmation_key: key(nsfw_confirmation_key),
      trusted_proxies: Object.freeze(trusted_proxies.map(proxy => {
        const address = typeof proxy === 'string' && readClientIP(proxy)
        if (!address) throw new Error()
        return address
      })),
    })
    return config
  } catch {
    throw new Error('Invalid GoFurry Web YAML. Check api_origin, HTTPS public_origin, trusted_proxies and distinct 32-byte base64url web_read_token and nsfw_confirmation_key')
  }
}
