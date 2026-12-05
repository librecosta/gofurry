import { useRef, useState } from 'react'
import { useMotionTiming } from '../../motion'

export type OverlayControl = { open: boolean; onOpenChange: (open: boolean) => void }

export function useOverlayState<Actions extends { unmount: () => void }>(control?: OverlayControl) {
  const [localOpen, setOpen] = useState(false)
  const open = control?.open ?? localOpen
  const actionsRef = useRef<Actions>(null)

  function onOpenChange(next: boolean, details: { preventUnmountOnClose: () => void }) {
    if (!next) details.preventUnmountOnClose()
    if (control) control.onOpenChange(next)
    else setOpen(next)
  }

  return {
    open,
    actionsRef,
    onOpenChange,
    finishExit: () => { if (!open) actionsRef.current?.unmount() },
  }
}

export function useOverlayMotion() {
  const transition = useMotionTiming(0.16, [0.2, 0, 0.3, 1])
  return { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition }
}
