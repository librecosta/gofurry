import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FolderOpenIcon } from '@phosphor-icons/react/dist/csr/FolderOpen'
import type { TreeNode } from '../ui/navigation/Tree'

export type Directory = {
  id: string
  parent?: string
  name: string
  zh?: string
  disabled?: boolean
  locked?: boolean
}

export const directories: Directory[] = [
  { id: 'root', name: 'Root', zh: '根目录' },
  { id: 'characters', parent: 'root', name: 'Characters', zh: '兽设' },
  { id: 'faolan', parent: 'characters', name: 'Faolan' },
  { id: 'sheet', parent: 'faolan', name: 'Model sheets', zh: '设定图' },
  { id: 'faces', parent: 'faolan', name: 'Expressions', zh: '表情' },
  { id: 'ref', parent: 'faolan', name: 'References', zh: '参考资料' },
  { id: 'clothes', parent: 'ref', name: 'Clothing', zh: '服饰' },
  { id: 'palette', parent: 'ref', name: 'Colors', zh: '配色' },
  { id: 'winter', parent: 'clothes', name: 'Winter', zh: '冬季' },
  { id: 'outerwear', parent: 'winter', name: 'Coats', zh: '外套' },
  { id: 'knit', parent: 'outerwear', name: 'Knitwear · 羊毛', zh: '羊毛 · Knitwear' },
  { id: 'others', parent: 'characters', name: 'Other Characters' },
  { id: 'wallpapers', parent: 'root', name: 'Wallpapers', zh: '壁纸' },
  { id: 'desktop', parent: 'wallpapers', name: 'Desktop' },
  { id: '4k', parent: 'desktop', name: '4K' },
  { id: 'wide', parent: 'desktop', name: 'Ultrawide' },
  { id: 'mobile', parent: 'wallpapers', name: 'Mobile' },
  { id: 'favorites', parent: 'root', name: 'Favorites', zh: '收藏' },
  { id: 'illustrations', parent: 'favorites', name: 'Illustrations' },
  { id: 'photos', parent: 'favorites', name: 'Photography' },
  { id: 'artists', parent: 'favorites', name: 'Artists' },
  { id: 'assets', parent: 'root', name: 'Assets', zh: '素材' },
  { id: 'icons', parent: 'assets', name: 'Icons' },
  { id: 'textures', parent: 'assets', name: 'Textures' },
  { id: 'archive', parent: 'root', name: 'Archive · 2025', zh: '归档 · 2025', locked: true },
  { id: 'offline', parent: 'root', name: 'Offline', zh: '离线目录', disabled: true },
  { id: 'inbox', parent: 'root', name: 'Unsorted', zh: '未整理' },
  { id: 'cn', parent: 'inbox', name: '未完成的兽设插画与服装细节参考资料' },
  { id: 'en', parent: 'inbox', name: 'Northern landscapes and winter lighting studies' },
  { id: 'mix', parent: 'inbox', name: 'Concept Art · 场景草稿' },
  { id: 'jp', parent: 'inbox', name: '春のスケッチ' },
]

export const initialBranches = ['root', 'characters', 'faolan', 'ref', 'wallpapers', 'desktop', 'inbox']

export function directoryModel(rows: Directory[], zh: boolean, reason?: (id: string) => string | undefined) {
  const byId = new Map(rows.map(row => [row.id, row]))
  function label(id: string) {
    const entry = byId.get(id)!
    return (zh && entry.zh) || entry.name
  }
  function path(id: string) {
    const result: string[] = []
    let node = byId.get(id)
    while (node) {
      result.unshift(node.id)
      node = node.parent ? byId.get(node.parent) : undefined
    }
    return result
  }
  function build(parent?: string): TreeNode[] {
    return rows
      .filter(row => row.parent === parent)
      .map(row => ({
        id: row.id,
        label: label(row.id),
        disabled: row.disabled,
        unselectable: reason?.(row.id),
        icon: FolderIcon,
        openIcon: FolderOpenIcon,
        children: build(row.id),
      }))
  }
  function writable(id: string) {
    const row = byId.get(id)
    return !!row && !row.disabled && !row.locked
  }
  const canDrag = (source: string) => source !== 'root' && writable(source)
  function canDrop(source: string, target: string) {
    return (
      canDrag(source) &&
      writable(target) &&
      byId.get(source)?.parent !== target &&
      !path(target).includes(source)
    )
  }
  return { items: build(), label, path, writable, canDrag, canDrop }
}
