import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { IconButton } from '../ui/actions/Actions'
import { Tooltip } from '../ui/floating/Tooltip'

export function CopyValue({
  value,
  label,
  zh,
  onAction,
}: {
  value: string
  label: string
  zh: boolean
  onAction: (message: string) => void
}) {
  async function write() {
    try {
      await navigator.clipboard.writeText(value)
      onAction(zh ? '已复制' : 'Copied')
    } catch {
      onAction(
        zh ? '复制失败，请选择文字后手动复制。' : 'Could not copy. Select the text and copy it manually.',
      )
    }
  }
  return (
    <Tooltip label={label}>
      <IconButton size="sm" aria-label={label} onClick={write}>
        <CopyIcon />
      </IconButton>
    </Tooltip>
  )
}
