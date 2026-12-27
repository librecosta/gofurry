import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Badge } from '../src/ui/display/Badge'
import { Tag, TagGroup } from '../src/ui/display/Tag'

function Example() {
  const [names, setNames] = useState(['One', 'Two', 'Three', 'Four'])
  return (
    <>
      <Badge count={0} />
      <Badge count={0} showZero />
      <Badge count={9} max={9} />
      <Badge count={10} max={9} />
      {(['soft', 'solid', 'subtle'] as const).map(variant => (
        <div key={variant}>
          {(['neutral', 'brand', 'info', 'success', 'warning', 'danger'] as const).map(tone => (
            <Badge key={tone} variant={variant} tone={tone}>
              {tone}
            </Badge>
          ))}
        </div>
      ))}
      <TagGroup
        label="Test tags"
        size="sm"
        maxVisible={2}
        items={names.map(name => ({
          id: name,
          label: name,
          onRemove: () => setNames(rows => rows.filter(row => row !== name)),
          removeLabel: 'Delete ' + name,
        }))}
      />
      <Tag label="A very long action tag" maxWidth={80} onAction={() => setNames([])} />
    </>
  )
}

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.dataset.surface = 'canvas'
  host.style.cssText = 'position:fixed;inset:80px auto auto 16px;width:400px;z-index:1'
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
