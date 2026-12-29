import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { TreePicker } from '../src/ui/fields/TreePicker'
import { FolderPicker } from '../src/ui/fields/FolderPicker'

function Example() {
  const [value, select] = useState<string | null>(null)
  const props = { value, onValueChange: select, emptyLabel: 'No items' }
  return (
    <>
      <TreePicker {...props} label="Empty" items={[]} />
      <TreePicker
        {...props}
        label="Locked"
        items={[{ id: 'locked', label: 'Locked' }]}
        disabled
        searchLabel="Find"
      />
      <FolderPicker
        {...props}
        label="Root only"
        mode="embedded"
        placeholder="Pick"
        root={{ id: 'home', label: 'Home' }}
      />
      <output>{value}</output>
    </>
  )
}

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.style.cssText =
    'position:fixed;inset:80px auto auto 16px;width:224px;background:var(--canvas);--tree-picker-height:90px;z-index:1'
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <Example />
    </StrictMode>,
  )
  return () => {
    root.unmount()
    host.remove()
  }
}
