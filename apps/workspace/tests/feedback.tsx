import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ToastProvider, useToast } from '../src/ui/feedback/Toast'
import { Button } from '../src/ui/actions/Actions'
import { TextField } from '../src/ui/fields/TextField'
import { ConfirmDialog } from '../src/ui/floating/Dialog'
import { Popover } from '../src/ui/floating/Popover'
import { Menu, MenuItem } from '../src/ui/floating/Menu'
import { Select } from '../src/ui/fields/Select'
import { Combobox } from '../src/ui/fields/Combobox'
import { MultiSelect } from '../src/ui/fields/MultiSelect'

const options = ['Red', 'Amber', 'Blue'].map(label => ({ value: label, label }))
function Controls() {
  const { show, update, dismiss } = useToast()
  const [open, set] = useState(false)
  const [clicks, count] = useState(0)
  return (
    <>
      <TextField label="Draft" />
      <Button onClick={() => show({ duration: 1000, message: 'One second', dismissible: true })}>
        Brief
      </Button>
      <Button onClick={() => show({ id: 'sticky', duration: 0, message: 'Persistent' })}>Pin</Button>
      <Button onClick={() => dismiss('sticky')}>Unpin</Button>
      <Button onClick={() => show({ tone: 'error', urgent: true, message: 'Session expired' })}>
        Urgent
      </Button>
      <Button
        onClick={() =>
          show({
            id: 'long',
            message: 'Illustration_'.repeat(28),
            action: {
              label: 'Check',
              onClick: id => {
                count(n => n + 1)
                update(id, { message: 'Done' })
              },
            },
          })
        }
      >
        Long
      </Button>
      <Button
        onClick={() => {
          for (const id of ['a', 'b', 'c']) show({ id, tone: 'loading', message: id })
          if (show({ id: 'd', tone: 'loading', message: 'd' }) === null) count(n => n + 1)
        }}
      >
        Fill slots
      </Button>
      <output>{clicks}</output>
      <ConfirmDialog
        danger
        title="Remove?"
        trigger={<Button>Confirm</Button>}
        open={open}
        onOpenChange={set}
        cancelLabel="Cancel"
        confirmLabel="Remove"
        onConfirm={() => set(false)}
      />
      <Popover title="Options" trigger={<Button>Panel</Button>}>
        <Button onClick={() => show({ message: 'Copied' })}>Copy</Button>
      </Popover>
      <Select label="Picker" options={options} />
      <Combobox label="Query" options={options} />
      <MultiSelect label="Tags" options={options} />
      <Menu trigger={<Button>Menu</Button>} label="Tools">
        <MenuItem label="Sort" />
      </Menu>
    </>
  )
}
export function mount() {
  const host = document.createElement('div')
  document.body.append(host)
  host.dataset.workspaceDesign = ''
  host.style.cssText = 'position:fixed;left:16px;top:30px;width:256px;background:var(--canvas)'
  const root = createRoot(host)
  root.render(
    <StrictMode>
      <ToastProvider>
        <Controls />
      </ToastProvider>
    </StrictMode>,
  )
  return () => {
    root.unmount()
    host.remove()
  }
}
