import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { Combobox, Autocomplete } from '../src/ui/fields/Combobox'

const choices = [
  { value: '', label: 'All' },
  { value: 'a', label: 'Same', icon: <TagIcon /> },
  { value: 'b', label: 'Same' },
  { value: 'c', label: 'Cloud' },
  { value: 'd', label: '山岚' },
]

function Fixture() {
  const [id, setId] = useState<string | null>(null)
  const [query, setQuery] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [limited, setLimited] = useState(false)
  const [changes, setChanges] = useState<(string | null)[]>([])
  const [queries, setQueries] = useState<(string | null)[]>([])
  const [submitted, submit] = useState('')
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <form
        id="picker"
        onSubmit={event => {
          event.preventDefault()
          submit(JSON.stringify([...new FormData(event.currentTarget)]))
        }}
      >
        <Combobox
          label="Entity"
          name="entity"
          required
          id="entity"
          ref={input}
          open={open}
          onOpenChange={setOpen}
          query={query}
          onQueryChange={next => {
            setQuery(next)
            setQueries(values => [...values, next])
          }}
          value={id}
          onValueChange={next => {
            setId(next)
            setChanges(values => [...values, next])
          }}
          options={limited ? choices.slice(3) : choices}
          placeholder="Pick one"
        />
        <Autocomplete
          label="Free"
          name="free"
          required
          value={text}
          onValueChange={setText}
          options={choices}
          hideLabel
        />
        <Combobox label="Preset" name="preset" options={choices} defaultValue="c" />
        <Autocomplete label="Note" name="note" options={[]} defaultValue="Start" />
        <Combobox label="Locked" name="locked" options={choices} defaultValue="a" readOnly />
        <Autocomplete label="Inactive" name="inactive" options={[]} defaultValue="Stop" disabled />
        <Combobox label="Off" name="off" options={choices} defaultValue="c" disabled />
        <button>Send</button>
        <button type="reset">Revert</button>
        <output id="changes">{JSON.stringify(changes)}</output>
        <output id="queries">{JSON.stringify(queries)}</output>
        <output id="submitted">{submitted}</output>
      </form>
      <Autocomplete
        label="Linked"
        name="linked"
        form="picker"
        options={[]}
        readOnly
        defaultValue="Original"
        description="Hint"
        keepDescription
        error="Message"
      />
      <button onClick={() => setId('b')}>Set second</button>
      <button onClick={() => setId(null)}>Unset</button>
      <button onClick={() => setLimited(!limited)}>Results</button>
      <button onClick={() => input.current?.focus()}>Focus</button>
    </>
  )
}

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.style.cssText = 'position: fixed; left: 36px; top: 56px; width: 380px; height: 550px; overflow:auto'
  document.body.append(host)
  const root = createRoot(host)
  root.render(<Fixture />)
  return () => {
    root.unmount()
    host.remove()
  }
}
