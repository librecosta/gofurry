export const overviewPath = '/workspace/'
export const galleryPath = '/workspace/gallery/'

export function isWorkspacePage(path: string) {
  return path === overviewPath || path === galleryPath
}

export function workspaceRedirect(url: URL) {
  const path = url.pathname
  let target: string | undefined
  if (path === '/workspace' || path === '/workspace/index.html' || path === overviewPath) {
    target = url.searchParams.has('folder') ? galleryPath : overviewPath
  } else if (path === '/workspace/gallery' || path === '/workspace/gallery/index.html') {
    target = galleryPath
  }
  if (target && target !== path)
    return { Location: target + url.search, 'Cache-Control': 'private, no-store' }
}
