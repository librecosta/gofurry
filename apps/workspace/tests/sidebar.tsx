import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { NavGroup, NavItem, SidebarNavigation } from '../src/ui/navigation/SidebarNavigation'

function Controls() {
  const [collapsed, set] = useState(false)
  const [length, resize] = useState(12)
  const [actions, log] = useState(0)
  return (
    <>
      <button onClick={() => set(v => !v)}>External toggle</button>
      <button onClick={() => resize(2)}>Shorten</button>
      <output>{actions}</output>
      <div style={{ height: 224 }}>
        <SidebarNavigation label="Test directory" collapsed={collapsed} onCollapsedChange={set}>
          <NavGroup>
            {!collapsed && <NavItem label="Extra" icon={FolderIcon} onClick={() => log(n => n + 1)} />}
            {Array.from({ length }, (_, i) => (
              <NavItem
                key={i}
                label={'Folder ' + i}
                icon={FolderIcon}
                disabled={i === 0}
                active={i === length - 1}
                onClick={() => log(n => n + 1)}
              />
            ))}
          </NavGroup>
        </SidebarNavigation>
      </div>
    </>
  )
}
export function mount() {
  const host = document.createElement('div')
  document.body.append(host)
  host.dataset.workspaceDesign = ''
  host.style.cssText = 'position:fixed;left:16px;top:72px;width:208px;z-index:1;background:var(--canvas)'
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
