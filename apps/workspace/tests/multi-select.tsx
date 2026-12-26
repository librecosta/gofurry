import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { MultiSelect } from '../src/ui/fields/MultiSelect'

const options = [
  { value: 'a', label: 'Same', icon: <TagIcon /> },
  { value: 'b', label: 'Same' },
  { value: 'c,d', label: 'Cloud' },
  { value: '', label: 'All' },
  { value: 'sn', label: '山岚' },
  { value: 'a', label: 'Same', icon: <TagIcon /> },
]
const extra = { value: 'z', label: 'Other' }
const action = {
  label: 'Add',
  icon: <TagIcon />,
  onActivate: () => {
    throw Error('Unexpected action')
  },
}
function Fixture() {
  const [ids, setIds] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [queries, setQueries] = useState<string[]>([])
  const [changes, setChanges] = useState<string[][]>([])
  const [submitted, submit] = useState('')
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState(options)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const version = useRef(0)
  function request(text: string) {
    const current = ++version.current
    setLoading(true)
    setError('')
    window.setTimeout(
      () => {
        if (current !== version.current) return
        setLoading(false)
        if (text === 'fail') setError('Unavailable')
        setResult(text === 'none' ? [] : text === 'slow' ? options : [extra])
      },
      text === 'slow' ? 500 : 50,
    )
  }
  return (
    <>
      <form
        id="multi"
        onSubmit={event => {
          event.preventDefault()
          submit(JSON.stringify([...new FormData(event.currentTarget)]))
        }}
      >
        <MultiSelect
          id="ids"
          name="ids"
          label="Entities"
          ref={input}
          required
          options={options}
          value={ids}
          inputValue={query}
          onInputValueChange={q => {
            setQuery(q)
            setQueries(all => [...all, q])
          }}
          onValueChange={next => {
            setIds(next)
            setChanges(all => [...all, next])
          }}
          open={open}
          onOpenChange={setOpen}
        />
        <MultiSelect label="Preset" name="preset" defaultValue={['b', 'c,d', 'b']} options={options} />
        <MultiSelect
          layout="inline"
          label="External"
          name="external"
          defaultValue={['a']}
          filter="external"
          options={result}
          loading={loading}
          suggestionError={error}
          onInputValueChange={request}
        />
        <MultiSelect
          label="Locked"
          name="locked"
          readOnly
          options={options}
          defaultValue={['c,d']}
          action={action}
        />
        <MultiSelect label="Off" name="off" disabled options={options} defaultValue={['b']} action={action} />
        <button>Send</button>
        <button type="reset">Revert</button>
      </form>
      <MultiSelect
        layout="inline"
        label="Linked"
        name="linked"
        form="multi"
        maxSelected={1}
        value={ids}
        onValueChange={setIds}
        options={options}
        selectedOptions={[extra]}
        action={action}
      />
      <div id="clip" style={{ height: 90, overflow: 'auto' }}>
        <MultiSelect label="Clipped" defaultValue={['a']} options={options} />
        <div style={{ height: 100 }} />
      </div>
      <button onClick={() => setIds(['z', 'a', 'b', 'z'])}>Replace</button>
      <button onClick={() => input.current?.focus()}>Focus</button>
      <output id="changes">{JSON.stringify(changes)}</output>
      <output id="queries">{JSON.stringify(queries)}</output>
      <output id="submitted">{submitted}</output>
    </>
  )
}

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.style.cssText = 'position:fixed;left:32px;top:64px;width:408px;height:650px;overflow:auto'
  document.body.append(host)
  const root = createRoot(host)
  root.render(<Fixture />)
  return () => {
    root.unmount()
    host.remove()
  }
}
