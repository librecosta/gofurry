import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { StarIcon } from '@phosphor-icons/react/dist/csr/Star'
import { Tabs, NavTabs, type TabItem } from '../src/ui/navigation/Tabs'
import { Drawer } from '../src/ui/floating/Drawer'
import { Breadcrumb } from '../src/ui/navigation/Breadcrumb'

function Controls() {
  const [wide, resize] = useState(false)
  const [changes, log] = useState<string[]>([])
  const [selected, set] = useState<string | null>('end')
  const [entries, change] = useState(['one', 'two', 'three', 'four', 'end'])
  const [next, toggle] = useState(false)
  const items: TabItem[] = entries.map(value => ({
    value,
    label: next && value === 'end' ? '保存先 • 文件' : 'Entry ' + value,
    count: next && value === 'end' ? 0 : undefined,
    icon: next && value === 'end' ? <StarIcon /> : undefined,
    panel: <input aria-label={'Edit ' + value} />,
    disabled: value === 'three',
  }))
  function record(id: string | null) {
    log(v => [...v, String(id)])
  }
  return (
    <>
      <button onClick={() => set('one')}>First</button>
      <button onClick={() => set('end')}>Last</button>
      <button onClick={() => toggle(!next)}>Rename</button>
      <button onClick={() => change(['new', ...entries].reverse())}>Reorder</button>
      <button onClick={() => change(entries.filter(i => i !== 'two'))}>Remove</button>
      <Drawer title="Sections" trigger={<button>Show drawer</button>} width={wide ? 820 : 292}>
        <button onClick={() => resize(!wide)}>Resize</button>
        <Tabs label="Drawer tabs" items={items} defaultValue="end" />
        <Breadcrumb
          label="Drawer path"
          items={entries.map(id => ({ id, label: 'Folder ' + id, href: '#' + id }))}
        />
      </Drawer>
      <output>{changes.join(',')}</output>
      <Tabs
        label="External"
        items={items}
        value={selected}
        onValueChange={id => {
          set(id)
          record(id)
        }}
      />
      <Tabs label="Dynamic" items={items} defaultValue="two" keepMounted onValueChange={record} />
      <NavTabs
        label="Local links"
        variant="soft"
        current="end"
        onNavigate={record}
        items={entries.map(id => ({ id, label: id, href: '#' + id, icon: <StarIcon />, count: 0 }))}
      />
      <Breadcrumb
        label="Local path"
        onNavigate={record}
        items={entries.map(id => ({ id, label: 'Long folder ' + id }))}
      />
    </>
  )
}

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.style.cssText =
    'position:fixed;inset:16px auto auto 16px;width:240px;background:var(--canvas);z-index:1'
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <Controls />
    </StrictMode>,
  )
  return () => {
    root.unmount()
    host.remove()
  }
}
