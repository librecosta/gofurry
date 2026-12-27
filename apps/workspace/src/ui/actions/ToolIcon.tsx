import { IconButton, type IconButtonProps } from './Actions'
import { Tooltip } from '../floating/Tooltip'
export function ToolIcon(props: IconButtonProps) {
  return (
    <Tooltip label={props['aria-label']}>
      <IconButton {...props} />
    </Tooltip>
  )
}
