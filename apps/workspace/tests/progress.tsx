import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { ProgressBar, UsageBar, type ProgressBarProps } from '../src/ui/feedback/Progress'

export function mount() {
  const host = document.createElement('div')
  host.dataset.workspaceDesign = ''
  host.dataset.surface = 'canvas'
  host.style.cssText = 'position:fixed;top:80px;left:16px;width:300px;z-index:1'
  document.body.append(host)
  const root = createRoot(host)
  function render(value: number, indeterminate = false, status: ProgressBarProps['status'] = 'running') {
    flushSync(() =>
      root.render(
        <>
          <ProgressBar
            aria-label="Work"
            max={200}
            value={value}
            indeterminate={indeterminate}
            status={status}
          />
          <UsageBar
            aria-label="Total"
            limit={100}
            reserved={12}
            used={value}
            tone="warning"
            aria-valuetext="Example quota"
          />
          <UsageBar aria-label="Unknown" used={45} limit={null} />
          <UsageBar aria-label="Invalid" used={45} limit={0} />
        </>,
      ),
    )
  }
  render(100)
  return {
    render,
    stop() {
      root.unmount()
      host.remove()
    },
  }
}
