import type { ReactNode } from 'react'
import { Menu } from '@base-ui/react/menu'

export function MenuPopup({
  label,
  children,
  align = 'start',
}: {
  label: string
  children: ReactNode
  align?: 'start' | 'end'
}) {
  return (
    <Menu.Portal>
      <Menu.Positioner
        align={align}
        sideOffset={align === 'end' ? 8 : 4}
        collisionPadding={8}
        className="positioner"
      >
        <Menu.Popup aria-label={label} className="popup">
          {children}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  )
}

export function MenuItem(props: Menu.Item.Props) {
  return <Menu.Item {...props} className="item" />
}
