import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Tree } from '../src/ui/navigation/Tree'

function Example() {
  const [calls, log] = useState<string[]>([])
  const [expanded, expand] = useState(new Set<string>())
  return (
    <>
      <Tree
        label="Topics"
        items={[{ id: 'type', label: 'Type', children: [{ id: 'font', label: 'Font' }] }]}
        expanded={expanded}
        onExpandedChange={expand}
        current={calls.at(-1)}
        onActivate={id => log(old => [...old, id])}
      />
      <output>{calls.join(',')}</output>
    </>
  )
}
export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.style.cssText =
    'position:fixed;inset:80px auto auto 16px;width:216px;height:160px;background:var(--canvas);z-index:1'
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
