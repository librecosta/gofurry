import { redirect } from '@tanstack/react-router'

// History and shared URLs can outlive a content confirmation. Keep other filters intact.
export function checkDirectoryRating(path: string, search: string, mode?: string) {
  const params = new URLSearchParams(search)
  if (mode === 'NSFW' || params.getAll('rating').length !== 1 || !['nsfw', 'sfw'].includes(params.get('rating') ?? '')) return
  params.delete('rating')
  params.delete('after')
  params.delete('cursor')
  throw redirect({ href: path + (params.size ? '?' + params : ''), replace: true, statusCode: 302, headers: { 'Cache-Control': 'no-store' } })
}
