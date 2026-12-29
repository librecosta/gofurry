import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Pagination } from '../src/ui/navigation/Pagination'
import { PaginationBar } from '../src/ui/navigation/PaginationBar'
import { LoadMore } from '../src/ui/feedback/LoadMore'

function Example() {
  const [count, setCount] = useState(1000)
  const [calls, record] = useState<number[]>([])
  const [loads, load] = useState(0)
  const [disabled, lock] = useState(false)
  const [loading, toggle] = useState(false)
  const shared = {
    page: calls.at(-1) ?? 500,
    disabled,
    onPageChange: (n: number) => record(old => [...old, n]),
  }
  return (
    <>
      <Pagination {...shared} pageCount={count} />
      <PaginationBar {...shared} label="Range" total={count} pageSize={20} summary="range" />
      <LoadMore
        disabled={disabled}
        shown={loads}
        onLoadMore={() => {
          load(n => n + 1)
          toggle(true)
        }}
        state={loading ? 'loading' : 'idle'}
      />
      <button onClick={() => lock(!disabled)}>Lock</button>
      <button onClick={() => setCount(7)}>Filter</button>
      <button onClick={() => setCount(1)}>Single</button>
      <button onClick={() => setCount(0)}>Empty</button>
      <button onClick={() => setCount(Number.MAX_SAFE_INTEGER)}>Huge</button>
      <output>{calls.join(',')}</output>
    </>
  )
}

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.style.cssText =
    'position:fixed;inset:80px auto auto 16px;width:520px;background:var(--canvas);z-index:1'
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
