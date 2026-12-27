import { useMemo } from 'react'
import { FolderPicker as Picker } from '../../../ui/fields/FolderPicker'
import type { TreeNode } from '../../../ui/navigation/Tree'
import { InlineNotice } from '../../../ui/feedback/InlineNotice'
import type { Locale } from '../../../i18n/preferences'
import { galleryText } from './gallery-text'
import { root, type FolderTree } from './folders'

type Props = {
  tree: FolderTree
  value: string
  locale: Locale
  onChange: (id: string) => void
  disabled?: boolean
  allowed?: (id: string) => boolean
  label?: string
}
export function FolderPicker({ tree, value, locale, onChange, disabled, allowed, label }: Props) {
  const text = galleryText[locale]
  const zh = locale === 'zh'
  const [node, available] = useMemo(() => {
    let available = false
    function branch(id: string, name: string): TreeNode {
      const invalid = allowed && !allowed(id)
      if (!invalid) available = true
      return {
        id,
        label: name,
        unselectable: invalid ? (zh ? '不能移动到此文件夹' : 'Unavailable destination') : false,
        children: tree.children.get(id)?.map(row => branch(row.id, row.name)),
      }
    }
    const node = branch(root, text.root)
    return [node, available] as const
  }, [tree, allowed, text, zh])
  const common = {
    root: node,
    value,
    onValueChange: onChange,
    disabled,
    label: label ?? text.destination,
    placeholder: text.root,
    emptyLabel: zh ? '未找到文件夹' : 'No matching folders',
    searchLabel: zh ? '搜索文件夹' : 'Search folders',
    clearLabel: zh ? '清除搜索' : 'Clear search',
  }
  if (!allowed) return <Picker {...common} mode="popover" />
  return (
    <>
      <Picker {...common} mode="embedded" pathLabel={text.destination} />
      {!available && (
        <InlineNotice>{zh ? '没有可移动到的文件夹。' : 'No available destination.'}</InlineNotice>
      )}
    </>
  )
}
