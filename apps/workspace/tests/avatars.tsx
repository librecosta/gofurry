import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Avatar } from '../src/ui/display/Avatar'
import { AvatarGroup } from '../src/ui/display/AvatarGroup'
import summit from '../src/ui-gallery/previews/images/summit.webp'

const cached = { small: summit, medium: summit, large: summit }
function candidates(key: string) {
  const src = '/workspace/avatar-test/' + key
  return { small: src + '-64.webp', medium: src + '-256.webp', large: src + '-512.webp' }
}
function Example() {
  const [key, change] = useState('cache')
  const [interactive, setInteractive] = useState(false)
  const [count, setCount] = useState(0)
  const members = Array.from({ length: count }, (_, i) => ({
    id: String(i),
    name: 'Member ' + (i + 1),
    anonymous: true,
  }))
  return (
    <>
      <Avatar alt="Preview" avatar={key === 'cache' ? cached : candidates(key)} />
      <Avatar alt="Incomplete" avatar={{ ...cached, medium: ' ' }} />
      <Avatar alt="Visitor" anonymous avatar={candidates('unused')} />
      {['bad', 'good', 'cache', 'slow'].map(k => (
        <button key={k} onClick={() => change(k)}>
          {k}
        </button>
      ))}
      <div style={{ width: 108 }}>
        <AvatarGroup
          members={members}
          label="Members"
          maxVisible={3}
          renderMemberDetails={interactive ? member => member.name : undefined}
        />
      </div>
      <button onClick={() => setInteractive(!interactive)}>Interactive</button>
      {interactive && (
        <select
          aria-label="Member count"
          value={count}
          onChange={event => setCount(Number(event.target.value))}
        >
          <option>4</option>
          <option>5</option>
        </select>
      )}
      {[0, 1, 3, 4, 5, 1248].map(n => (
        <button key={n} onClick={() => setCount(n)}>
          {n}
        </button>
      ))}
    </>
  )
}

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.dataset.surface = 'canvas'
  host.style.cssText = 'position:fixed;inset:80px auto auto 16px;width:300px;z-index:1'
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
