import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Button } from '../src/ui/actions/Actions'
import { Popover, type PopoverProps } from '../src/ui/floating/Popover'

// Mount through the Workspace Vite server. Keep API edge cases out of the component gallery.
type Options = Pick<PopoverProps, 'align' | 'side' | 'defaultOpen' | 'width'> & {
  disabled?: boolean
  focusInput?: boolean
}
function Fixture({ disabled, focusInput, ...props }: Options) {
  const [changes, setChanges] = useState<string[]>([])
  const [expanded, setExpanded] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <>
      <div style={{ height: 120, overflow: 'auto' }} role="region" aria-label="Anchor scroll">
        <div style={{ padding: '36px 0 160px' }}>
          <Popover
            {...props}
            aria-label="Properties"
            trigger={
              <Button id="property-button" ref={trigger} disabled={disabled}>
                Properties
              </Button>
            }
            initialFocus={focusInput ? input : undefined}
            onOpenChange={open => setChanges(list => [...list, trigger.current?.id + ' ' + open])}
          >
            <input ref={input} aria-label="Caption" />
            <Button onClick={() => setExpanded(value => !value)}>Details</Button>
            {expanded && <p>Additional image information</p>}
          </Popover>
        </div>
      </div>
      <button type="button">Next control</button>
      <output>{changes.join(', ')}</output>
    </>
  )
}

export function mount(props: Options) {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.style.cssText = 'position:fixed;left:45%;top:42%;width:184px'
  document.body.append(host)
  const root = createRoot(host)
  root.render(<Fixture {...props} />)
  return () => {
    root.unmount()
    host.remove()
  }
}
