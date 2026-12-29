import { createRoot } from 'react-dom/client'
import { Button } from '../src/ui/actions/Actions'
import { List, ListItem } from '../src/ui/display/List'

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.dataset.surface = 'surface'
  host.style.cssText = 'position:fixed;inset:80px auto auto 0;width:180px'
  document.body.append(host)
  const root = createRoot(host)
  root.render(
    <>
      <List aria-label="Empty" />
      <List size="lg" aria-label="Narrow">
        <ListItem size="sm" title="Notes" />
        <ListItem
          wrap
          title="SnowLeopardWinterPortraitArchive.webp"
          description="冬の夜 · 冬季插画与角色设计参考资料"
        />
        <ListItem
          title="Metadata"
          trailing={
            <Button size="sm" onClick={() => (host.dataset.edited = 'true')}>
              Edit
            </Button>
          }
        />
        <ListItem href="#loading" title="Locked" disabled />
      </List>
    </>,
  )
  return () => {
    root.unmount()
    host.remove()
  }
}
