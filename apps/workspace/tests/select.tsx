import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { Select } from '../src/ui/fields/Select'
import { TextField } from '../src/ui/fields/TextField'

function Fixture() {
  const [value, setValue] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [extended, setExtended] = useState(false)
  const [changes, setChanges] = useState<string[]>([])
  const trigger = useRef<HTMLButtonElement>(null)
  const items = [
    { value: '', label: 'Any' },
    { value: 'image/png', label: 'PNG', icon: <ImageIcon /> },
  ]
  return (
    <>
      <form id="selection">
        <Select
          aria-label="Controlled"
          id="controlled"
          ref={trigger}
          name="kind"
          width="content"
          value={value}
          open={open}
          placeholder="Choose a format"
          options={
            extended
              ? [
                  ...items,
                  { value: 'tiff', label: 'Uncompressed tagged image file format', icon: <ImageIcon /> },
                ]
              : items
          }
          onOpenChange={setOpen}
          onValueChange={next => {
            setValue(next)
            setChanges(prev => [...prev, next])
          }}
        />
        <button type="reset">Revert</button>
        <output>{JSON.stringify(changes)}</output>
      </form>
      <button onClick={() => setValue(null)}>Clear</button>
      <button onClick={() => setValue('image/png')}>Set PNG</button>
      <button onClick={() => setExtended(!extended)}>Options</button>
      <button onClick={() => trigger.current?.focus()}>Focus</button>
      <div id="external">External hint</div>
      <Select
        label="Linked"
        form="selection"
        name="linked"
        options={items}
        size="sm"
        defaultValue="image/png"
        aria-describedby="external"
        description="Local hint"
        error="Wrong format"
        keepDescription
      />
      <TextField label="Reference" size="sm" />
    </>
  )
}

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.style.cssText = 'position: fixed; left: 36px; top: 56px; width: 380px; height: 340px; overflow: auto'
  document.body.append(host)
  const root = createRoot(host)
  root.render(<Fixture />)
  return () => {
    root.unmount()
    host.remove()
  }
}
