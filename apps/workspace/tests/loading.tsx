import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { LoadingState, Skeleton } from '../src/ui/feedback/Loading'
import { useDelayedLoading } from '../src/ui/feedback/useDelayedLoading'

function Sample({ pending, delay }: { pending: boolean; delay?: number }) {
  const visible = useDelayedLoading(pending, delay)
  return (
    <div aria-busy={pending} style={{ display: 'flex', width: 60, height: 40 }}>
      <Skeleton shape="circle" size={40} />
      <Skeleton shape="block" width={90} radius="none" />
      {visible && <LoadingState hideLabel label="Reading files" />}
    </div>
  )
}

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.dataset.surface = 'surface'
  host.id = 'delay-fixture'
  document.body.append(host)
  const root = createRoot(host)
  return {
    render(pending: boolean, delay?: number) {
      flushSync(() =>
        root.render(
          <StrictMode>
            <Sample pending={pending} delay={delay} />
          </StrictMode>,
        ),
      )
    },
    stop() {
      root.unmount()
      host.remove()
    },
  }
}
