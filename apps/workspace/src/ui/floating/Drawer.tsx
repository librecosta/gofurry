import { Modal, ModalClose, type ModalProps } from './Modal'

export const DrawerClose = ModalClose
export type DrawerProps = ModalProps & { side?: 'right' | 'left' }

export function Drawer({ side = 'right', ...props }: DrawerProps) {
  return <Modal {...props} side={side} />
}
