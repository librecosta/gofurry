import { useRef } from 'react'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { ResizeIcon } from '@phosphor-icons/react/dist/csr/Resize'
import { ToolIcon } from '../actions/ToolIcon'
import { Popover } from '../floating/Popover'
import { SegmentedControl } from '../choices/SegmentedControl'
import styles from './ThumbnailSize.module.scss'
export const thumbScale = { small: 0.8, medium: 1, large: 1.25 }
export type ThumbSize = keyof typeof thumbScale
export function sizes(zh: boolean) {
  return [
    { value: 'small', label: zh ? '小' : 'Small' },
    { value: 'medium', label: zh ? '中' : 'Medium' },
    { value: 'large', label: zh ? '大' : 'Large' },
  ] as const
}
export function ThumbnailSize({
  zh,
  value,
  onChange,
}: {
  zh: boolean
  value: ThumbSize
  onChange: (next: ThumbSize) => void
}) {
  const label = zh ? '缩略图尺寸' : 'Thumbnail size'
  const reset = zh ? '恢复默认' : 'Reset size'
  const control = useRef<HTMLDivElement>(null)
  return (
    <Popover
      aria-label={label}
      className={styles.sizePanel}
      align="end"
      width={224}
      trigger={
        <ToolIcon aria-label={label}>
          <ResizeIcon />
        </ToolIcon>
      }
    >
      <div ref={control} className={styles.sizeControls}>
        <div className={styles.sizeTitle}>
          {label}
          <ToolIcon
            aria-label={reset}
            size="xs"
            disabled={value === 'medium'}
            onClick={() => {
              // The reset button will be disabled. Keep keyboard focus on Medium.
              control.current
                ?.querySelectorAll<HTMLElement>('[role="radio"]')[1]
                ?.focus({ preventScroll: true })
              onChange('medium')
            }}
          >
            <ArrowCounterClockwiseIcon />
          </ToolIcon>
        </div>
        <SegmentedControl
          aria-label={label}
          layout="equal"
          value={value}
          options={sizes(zh)}
          onValueChange={onChange}
        />
      </div>
    </Popover>
  )
}
