import { useState, useEffect } from 'react'
import { NavigationDemo } from '../NavigationDemo'
import { GalleryScene } from './GalleryScene'
import { EditForm, Menus, Overlay } from './Scenes'
export type Panel = 'menu' | 'account' | 'dialog' | 'folder' | 'filters' | 'tags' | 'upload' | null
function useSample(zh: boolean) {
  const [panel, show] = useState<Panel>(null)
  const [term, search] = useState('')
  const [selected, select] = useState(1)
  const [expanded, expand] = useState(true)
  const [treeOpen, setTreeOpen] = useState(true)
  const [sort, sortBy] = useState(0)
  const [folder, rename] = useState('Hokkaido')
  const [target, pick] = useState(1)
  const [filename, edit] = useState('2026 冬季旅行 · Hokkaido.webp')
  const [tag, setTag] = useState('Winter')
  const [saved, save] = useState(false)
  return {
    zh,
    panel,
    show,
    term,
    search,
    selected,
    select,
    expanded,
    treeOpen,
    setTreeOpen,
    expand,
    sort,
    sortBy,
    folder,
    rename,
    target,
    pick,
    filename,
    edit,
    tag,
    setTag,
    saved,
    save,
  }
}
export type Demo = ReturnType<typeof useSample>

export function Patterns({ zh, scene }: { zh: boolean; scene: string }) {
  const [compact, toggle] = useState(false)
  const demo = useSample(zh)
  const { panel, show } = demo
  useEffect(() => {
    if (!panel) return
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        show(null)
      }
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [panel, show])
  const preview = (children?: React.ReactNode) => (
    <GalleryScene {...demo} compact={compact} toggle={() => toggle(!compact)} scene={scene}>
      {children}
    </GalleryScene>
  )
  return (
    <>
      {scene === 'form' ? (
        <EditForm {...demo} />
      ) : scene === 'menus' ? (
        <Menus {...demo} />
      ) : scene === 'shell' ? (
        <NavigationDemo zh={zh} shell={preview} />
      ) : (
        preview()
      )}
      <Overlay {...demo} />
    </>
  )
}
