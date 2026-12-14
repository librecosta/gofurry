const campaignKeys = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'])

function isCampaign(pair: string) {
  try {
    const key = decodeURIComponent(pair.split('=', 1)[0])
    return campaignKeys.has(key) && !/[\p{Cc}\uFFFD]/u.test(decodeURIComponent(pair))
  } catch {
    return false
  }
}

// Preserve the original encoding and duplicate keys for the route's own validation.
export function businessQuery(search: string) {
  if (!search || !search.startsWith('?')) return search
  const fields = search.slice(1).split('&').filter(pair => !isCampaign(pair))
  return fields.length ? '?' + fields.join('&') : ''
}

export function withCampaign(href: string, search: string) {
  const campaign = search.slice(1).split('&').filter(isCampaign)
  if (!campaign.length) return href
  const [path, hash] = href.split('#')
  return path + (path.includes('?') ? '&' : '?') + campaign.join('&') + (hash ? '#' + hash : '')
}
