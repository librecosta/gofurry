export const overviewPath = '/workspace/'
export const trashPath = '/workspace/trash/'
export const guidePath = '/workspace/guide/'
export function isGuide(path: string) {
  return /^\/workspace\/guide\/(?:[a-z0-9-]+\/){0,2}$/.test(path)
}
export const galleryPath = '/workspace/gallery/'

export const albumsPath = '/workspace/albums/'
export const sharesPath = '/workspace/shares/'
export function albumID(path = location.pathname) {
  return /^\/workspace\/albums\/([a-f0-9-]{36})\/$/.exec(path)?.[1]
}
export const settingsPaths = {
  general: '/workspace/settings/',
  gallery: '/workspace/settings/gallery/',
  storage: '/workspace/settings/storage/',
  data: '/workspace/settings/data/',
} as const
export type Section = keyof typeof settingsPaths
const sections = Object.keys(settingsPaths) as Section[]
export function settingsSection(path: string) {
  return sections.find(key => settingsPaths[key] === path)
}

export function isWorkspacePage(path: string) {
  return (
    isGuide(path) ||
    path === albumsPath ||
    path === sharesPath ||
    !!albumID(path) ||
    path === overviewPath ||
    path === trashPath ||
    path === galleryPath ||
    !!settingsSection(path)
  )
}

export function workspaceRedirect(url: URL) {
  const path = url.pathname
  let target: string | undefined
  if (isGuide(path + '/')) target = path + '/'
  else if (/^\/workspace\/(albums(?:\/[a-f0-9-]{36})?|shares)$/.test(path)) target = path + '/'
  else if (path === '/workspace' || path === '/workspace/index.html' || path === overviewPath) {
    target = url.searchParams.has('folder') ? galleryPath : overviewPath
  } else if (path === '/workspace/trash' || path === trashPath + 'index.html') {
    target = trashPath
  } else if (path === '/workspace/gallery' || path === '/workspace/gallery/index.html') {
    target = galleryPath
  } else {
    target = Object.values(settingsPaths).find(
      item => path === item.slice(0, -1) || path === item + 'index.html',
    )
  }
  if (target && target !== path)
    return { Location: target + url.search, 'Cache-Control': 'private, no-store' }
}
