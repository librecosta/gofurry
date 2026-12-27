import { directories, directoryModel, type Directory } from './treeDirectories'

export const pickerDirectories: Directory[] = [
  ...directories,
  { id: 'copy', parent: 'assets', name: 'Faolan' },
  { id: 'second-desktop', parent: 'favorites', name: 'Desktop' },
  { id: 'ko', parent: 'inbox', name: '여행 사진' },
]

export type MoveKind = 'image' | 'batch' | 'folder' | 'empty'

export function moveTargets(rows: Directory[], images: string[], kind: MoveKind, zh: boolean) {
  const folders = kind === 'empty' ? rows.slice(0, 1) : rows
  const model = directoryModel(folders, zh)
  const source = folders.find(row => row.id === 'faolan')
  const locations = kind === 'empty' ? ['root'] : kind === 'batch' ? images : images.slice(0, 1)
  const height = Math.max(
    ...folders.map(row => {
      const path = model.path(row.id)
      return path.includes('faolan') ? path.length - path.indexOf('faolan') : 0
    }),
  )
  const sameName = (parent: string, name: string) =>
    folders.some(row => row.parent === parent && model.label(row.id).toLowerCase() === name.toLowerCase())
  function reason(id: string) {
    const path = model.path(id)
    const parent = zh ? '已经在此目录中' : 'Already in this folder'
    if (!path.length || folders.find(row => row.id === id)?.disabled) return zh ? '目录不可用' : 'Unavailable'
    if (kind !== 'folder' || !source) return locations.some(location => location !== id) ? undefined : parent
    if (source.parent === id) return parent
    if (id === source.id) return zh ? '不能移入自身' : 'Cannot move into itself'
    if (path.includes(source.id)) return zh ? '不能移入子目录' : 'Cannot move into a descendant'
    if (sameName(id, source.name)) return zh ? '此处有同名文件夹' : 'A folder with this name already exists'
    if (path.length - 1 + height > 16) return zh ? '超出目录深度限制' : 'Folder depth limit exceeded'
  }
  function creationError(id: string) {
    if (!model.writable(id)) return zh ? '禁止新建' : 'Creation restricted'
    if (model.path(id).length > 16) return zh ? '已达到目录深度限制' : 'Folder depth limit reached'
  }
  const root = directoryModel(folders, zh, reason).items[0]
  return { root, reason, creationError, sameName, label: model.label }
}
