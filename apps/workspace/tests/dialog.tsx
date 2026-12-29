import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { Button, IconButton } from '../src/ui/actions/Actions'
import { Textarea } from '../src/ui/fields/Textarea'
import { Autocomplete, Combobox } from '../src/ui/fields/Combobox'
import { Select } from '../src/ui/fields/Select'
import { Dialog, DialogClose, ConfirmDialog } from '../src/ui/floating/Dialog'
import { Menu, MenuItem } from '../src/ui/floating/Menu'
import { Tooltip } from '../src/ui/floating/Tooltip'
import { Popover } from '../src/ui/floating/Popover'

const options = ['Autumn', 'Winter', '秋'].map(label => ({ value: label, label }))

function Fixture() {
  const [events, log] = useState<string[]>([])
  const [removed, remove] = useState(false)
  const [open, show] = useState(false)
  const fallback = useRef<HTMLButtonElement>(null)
  const [count, update] = useState(0)
  const [submitted, submit] = useState(0)
  return (
    <>
      <Button ref={fallback}>Fallback</Button>
      <Dialog
        defaultOpen
        aria-label="Preset"
        width={410}
        disablePointerDismissal
        onOpenChange={(_, details) => log(old => [...old, details.reason])}
        trigger={
          <IconButton aria-label="Preset">
            <PlusIcon />
          </IconButton>
        }
      >
        <DialogClose render={<Button>Finish</Button>} />
      </Dialog>
      <output id="events">{events.join(',')}</output>
      <Dialog title="Guard" trigger={<Button disabled>Unavailable</Button>}>
        Hidden
      </Dialog>
      <Dialog
        title="Short task"
        trigger={removed ? undefined : <Button>Transient</Button>}
        finalFocus={fallback}
      >
        <Button onClick={() => remove(true)}>Unmount trigger</Button>
      </Dialog>
      <Dialog title="Controls" closeLabel="Dismiss" trigger={<Button>Open controls</Button>}>
        <form
          onSubmit={e => {
            e.preventDefault()
            submit(n => n + 1)
          }}
        >
          <Select label="Season" options={options} />
          <Combobox label="Entity" options={options} />
          <Autocomplete label="Free" options={options} />
          <Textarea label="Notes" rows={2} />
          <Menu label="Local" trigger={<Button>Actions</Button>}>
            <MenuItem label="Keep" />
          </Menu>
          <Tooltip label="Hint">
            <Button>Help</Button>
          </Tooltip>
          <Popover title="Details" trigger={<Button>Info</Button>}>
            <Button>Inside</Button>
          </Popover>
          <Button type="submit">Submit</Button>
          <output id="submitted">{submitted}</output>
        </form>
      </Dialog>
      <ConfirmDialog
        trigger={<Button>Remove</Button>}
        open={open}
        onOpenChange={show}
        title="Sure?"
        danger
        cancelLabel="Back"
        confirmLabel="Proceed"
        onConfirm={() => {
          update(n => n + 1)
          show(false)
        }}
      />
      <output id="calls">{count}</output>
    </>
  )
}
export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.style.cssText = 'position:fixed;top:64px;left:40px;padding:16px'
  document.body.append(host)
  const root = createRoot(host)
  root.render(<Fixture />)
  return () => {
    root.unmount()
    host.remove()
  }
}
