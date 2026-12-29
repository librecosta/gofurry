import {
  albumID,
  albumsPath,
  galleryPath,
  overviewPath,
  sharesPath,
  trashPath,
} from '../../app/routes/paths.ts'

import { resolveArticle, type Article } from './registry.ts'

export function returnPath(source: unknown, product?: Article['product']) {
  const fallback = product === 'gallery' ? galleryPath : overviewPath
  if (typeof source !== 'string') return fallback
  const [path] = source.split('?')
  if (path === overviewPath || path === trashPath) return overviewPath
  if (path !== galleryPath && path !== albumsPath && path !== sharesPath && !albumID(path)) return fallback
  return source
}
// Only registered article links and simple local anchors are live.
export function guideLink(value: string) {
  const [path, hash, ...rest] = value.split('#')
  if (rest.length || (hash !== undefined && !/^[a-z][a-z0-9-]*$/.test(hash))) return
  if (path ? resolveArticle(path) : hash) return value
}
