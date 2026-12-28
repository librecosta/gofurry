export const overviewPath = '/workspace/'
export const trashPath = '/workspace/trash/'
export const galleryPath = '/workspace/gallery/'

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
  return path === overviewPath || path === trashPath || path === galleryPath || !!settingsSection(path)
}

export function workspaceRedirect(url: URL) {
  const path = url.pathname
  let target: string | undefined
  if (path === '/workspace' || path === '/workspace/index.html' || path === overviewPath) {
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
