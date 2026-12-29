import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { Button, IconButton } from '../src/ui/actions/Actions'
import { Drawer, DrawerClose } from '../src/ui/floating/Drawer'
import { Dialog } from '../src/ui/floating/Dialog'
import { Popover } from '../src/ui/floating/Popover'
import { Menu, MenuItem } from '../src/ui/floating/Menu'
import { Combobox, Autocomplete } from '../src/ui/fields/Combobox'
import { MultiSelect } from '../src/ui/fields/MultiSelect'
import { Select } from '../src/ui/fields/Select'
import { TextField } from '../src/ui/fields/TextField'

const options = ['Autumn', 'Winter', '秋'].map(label => ({ value: label, label }))
const tags = Array.from({ length: 22 }, (_, i) => ({
  value: String(i),
  label: i === 1 ? 'VeryLongTag'.repeat(10) : 'Tag ' + i,
}))
function Fixture() {
  const [events, log] = useState<string[]>([])
  const [open, show] = useState(false)
  const [present, keep] = useState(true)
  const [busy, wait] = useState(false)
  const [submitted, submit] = useState(0)
  const opener = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  return (
    <>
      <Drawer
        defaultOpen
        aria-label="Preset"
        width={415}
        disablePointerDismissal
        ref={panel}
        trigger={
          <IconButton ref={opener} aria-label="Preset">
            <PlusIcon />
          </IconButton>
        }
        onOpenChange={(_, details) => log(old => [...old, details.reason])}
        onOpenChangeComplete={active => {
          if (active) log(old => [...old, panel.current?.role ?? 'missing'])
        }}
      >
        <DrawerClose render={<Button>Finish</Button>} />
      </Drawer>
      <output id="events">{events.join(',')}</output>
      <Drawer trigger={<Button disabled>Blocked</Button>} title="Blocked" />
      <Drawer
        trigger={present ? <Button>Temporary</Button> : undefined}
        title={'A long title '.repeat(7)}
        description={'A long description '.repeat(7)}
        closeLabel="Dismiss"
        finalFocus={opener}
      >
        <Button onClick={() => keep(false)}>Remove opener</Button>
      </Drawer>
      <Menu label="Commands" trigger={<Button ref={menu}>Commands</Button>}>
        <MenuItem label="Edit" onClick={() => show(true)} />
      </Menu>
      <Drawer open={open} onOpenChange={show} title="Edit" initialFocus={field} finalFocus={menu}>
        <TextField ref={field} label="Name" />
        <Button onClick={() => show(false)}>Done</Button>
      </Drawer>
      <Drawer title="Test controls" closeLabel="Dismiss" trigger={<Button>Controls</Button>}>
        <form
          onSubmit={e => {
            e.preventDefault()
            submit(n => n + 1)
          }}
        >
          <Combobox
            options={options}
            label="Season"
            defaultValue="Autumn"
            clearable
            loading={busy}
            loadingText="Looking up seasons"
          />
          <Button onClick={() => wait(!busy)}>Toggle loading</Button>
          <Autocomplete label="Free" options={options} clearable />
          <MultiSelect
            label="Many"
            options={tags}
            maxSelected={20}
            defaultValue={tags.slice(0, 8).map(t => t.value)}
          />
          <Popover title="Details" trigger={<Button>Details</Button>}>
            <Button>Inside</Button>
          </Popover>
          <Dialog title="Inner" trigger={<Button>Child</Button>}>
            <Select label="Choice" options={options} />
          </Dialog>
          <Button type="submit">Submit</Button>
          <output id="submissions">{submitted}</output>
        </form>
      </Drawer>
    </>
  )
}
export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.style.cssText = 'position:fixed;top:64px;left:32px'
  document.body.append(host)
  const root = createRoot(host)
  root.render(<Fixture />)
  return () => {
    root.unmount()
    host.remove()
  }
}
