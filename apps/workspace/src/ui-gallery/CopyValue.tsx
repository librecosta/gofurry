import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { IconButton } from '../ui/actions/Actions'
import { Tooltip } from '../ui/floating/Tooltip'

export async function copyValue(value: string, zh: boolean, onAction: (message: string) => void) {
  try {
    await navigator.clipboard.writeText(value)
    onAction(zh ? '已复制' : 'Copied')
  } catch {
    onAction(
      zh ? '复制失败，请选择文字后手动复制。' : 'Could not copy. Select the text and copy it manually.',
    )
  }
}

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
  return (
    <Tooltip label={label}>
      <IconButton size="sm" aria-label={label} onClick={() => copyValue(value, zh, onAction)}>
        <CopyIcon />
      </IconButton>
    </Tooltip>
  )
}
