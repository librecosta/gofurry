import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Menu } from '@base-ui/react/menu'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { Button, IconButton, type ButtonProps } from './Actions'
import styles from './ActionGroups.module.scss'

export type SplitButtonProps = Omit<ButtonProps, 'tone' | 'variant' | 'trailingIcon'> & {
  variant?: 'primary' | 'secondary' | 'outline'
  primaryDisabled?: boolean
  menuLabel: string
  menu: ReactNode
  onOpenChange?: Menu.Root.Props['onOpenChange']
}

export function SplitButton({
  variant = 'secondary',
  size = 'md',
  menuLabel,
  menu,
  onOpenChange,
  disabled,
  primaryDisabled,
  loading,
  className,
  ...primary
}: SplitButtonProps) {
  const anchor = useRef<HTMLDivElement>(null)
  const actions = useRef<Menu.Root.Actions>(null)
  const blocked = Boolean(disabled || loading)

  useLayoutEffect(() => {
    if (blocked) actions.current?.close()
  }, [blocked])

  return (
    <Menu.Root modal={false} actionsRef={actions} disabled={blocked} onOpenChange={onOpenChange}>
      <div
        ref={anchor}
        role="group"
        aria-label={menuLabel}
        aria-disabled={disabled || undefined}
        tabIndex={-1}
        data-joined={variant}
        className={[styles.joined, className].filter(Boolean).join(' ')}
      >
        <Button
          {...primary}
          variant={variant}
          size={size}
          disabled={disabled || primaryDisabled}
          loading={loading}
        />
        <Menu.Trigger
          disabled={blocked}
          render={
            <IconButton
              type="button"
              aria-label={menuLabel}
              variant={variant}
              size={size}
              className={styles.trigger}
            >
              <CaretDownIcon weight="regular" />
            </IconButton>
          }
        />
      </div>
      <Menu.Portal data-workspace-design="">
        <Menu.Positioner
          anchor={anchor}
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className={styles.positioner}
        >
          <Menu.Popup
            aria-label={menuLabel}
            data-action-surface="elevated"
            className={styles.menu}
            finalFocus={blocked ? anchor : undefined}
          >
            {!blocked && menu}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
