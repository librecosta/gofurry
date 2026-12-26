import type { BaseUIEvent } from '@base-ui/react'
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type Ref,
  type RefObject,
  type KeyboardEvent,
} from 'react'
import { Combobox as Base } from '@base-ui/react/combobox'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import actions from '../actions/Actions.module.scss'
import { FloatingSurface, floatingPosition } from '../floating/FloatingSurface'
import compact from '../floating/Menu.module.scss'
import type { FieldProps } from './FieldFrame'
import type { SelectOption } from './Select'
import picker from './Select.module.scss'
import styles from './Combobox.module.scss'

export type CandidateProps = FieldProps & {
  name?: string
  form?: string
  required?: boolean
  disabled?: boolean
  readOnly?: boolean
  ref?: Ref<HTMLInputElement>
  placeholder?: string
  size?: 'sm' | 'md'
  variant?: 'filled' | 'outline'
  filter?: 'local' | 'external'
  loading?: boolean
  loadingText?: string
  emptyText?: string
  suggestionError?: string
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
}

export type CandidateAction = { label: string; icon: ReactElement; onActivate: () => void }
export type Candidate = SelectOption | CandidateAction

export function guardEditorKey(
  event: BaseUIEvent<KeyboardEvent<HTMLInputElement>>,
  composing: boolean,
  open?: boolean,
) {
  if (composing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
    event.preventBaseUIHandler()
    if (event.key === 'Enter') event.preventDefault()
    if (event.key === 'Escape' || event.key === 'Enter') event.stopPropagation()
    return true
  }
  if ((!open && event.key === 'Escape') || event.key === 'Home' || event.key === 'End') {
    // Escape on a closed field belongs to its parent, Home/End to the editor.
    event.preventBaseUIHandler()
  }
  return false
}

export function useCandidates<Item>(
  props: CandidateProps,
  items: readonly Item[],
  anchor: RefObject<HTMLElement | null>,
) {
  const actionsRef = useRef<Base.Root.Actions>(null)
  const [local, setLocal] = useState(!!props.defaultOpen)
  const locked = props.disabled || props.readOnly
  const open = !locked && (props.open ?? local)
  // A fully clipped anchor hides the portal but would leave the list
  // owning virtual focus, including when a parent popover scrolls away.
  useLayoutEffect(() => {
    if (!open || !anchor.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) actionsRef.current?.close()
    })
    observer.observe(anchor.current)
    return () => observer.disconnect()
  }, [open, anchor])

  function onOpenChange(next: boolean) {
    if (locked || next === open) return
    // Finish an interrupted exit before Base reuses the previous active row.
    if (next) actionsRef.current?.unmount()
    if (props.open === undefined) setLocal(next)
    props.onOpenChange?.(next)
  }
  return {
    open,
    onOpenChange,
    actionsRef,
    modal: false,
    disabled: props.disabled,
    readOnly: props.readOnly,
    items: props.loading || props.suggestionError ? [] : items,
    filter: props.filter === 'external' ? null : undefined,
  }
}

function matchLabel(label: string, query: string) {
  if (!query) return label
  const start = label.toLowerCase().indexOf(query.toLowerCase())
  if (start < 0) return label
  const end = start + query.length
  return (
    <>
      {label.slice(0, start)}
      <strong>{label.slice(start, end)}</strong>
      {label.slice(end)}
    </>
  )
}

function Feedback({
  loading,
  loadingText = 'Loading…',
  suggestionError,
  emptyText = 'No matches',
}: CandidateProps) {
  const [show, setShow] = useState(false)
  useLayoutEffect(() => {
    if (!loading) {
      setShow(false)
      return
    }
    const timer = window.setTimeout(() => setShow(true), 150)
    return () => window.clearTimeout(timer)
  }, [loading])
  return (
    <div className={styles.feedback}>
      {loading
        ? show && (
            <>
              <CircleNotchIcon className={actions.spinner} aria-hidden="true" />
              {loadingText}
            </>
          )
        : suggestionError || emptyText}
    </div>
  )
}

export function CandidateList({
  anchor,
  loading,
  loadingText,
  suggestionError,
  emptyText,
  label,
  labelledBy,
  check,
  filter,
  match,
  persistent,
}: Pick<CandidateProps, 'loading' | 'loadingText' | 'suggestionError' | 'emptyText' | 'filter' | 'label'> & {
  labelledBy?: string
  check?: boolean
  match: string
  anchor?: Base.Positioner.Props['anchor']
  persistent?: boolean
}) {
  const content = (
    <>
      <Base.Empty>
        <Feedback {...{ loading, loadingText, emptyText, suggestionError }} />
      </Base.Empty>
      <Base.List aria-label={label} aria-labelledby={labelledBy} className={styles.list}>
        {(item: Candidate) => (
          <Base.Item
            key={'onActivate' in item ? 'action' : 'id:' + item.value}
            data-action={'onActivate' in item || undefined}
            value={item}
            aria-label={item.label}
            disabled={'disabled' in item && item.disabled}
            className={compact.item}
          >
            {item.icon && (
              <span className={'onActivate' in item ? styles.actionIcon : compact.icon} aria-hidden="true">
                {item.icon}
              </span>
            )}
            <span className={compact.text}>
              {matchLabel(item.label, 'onActivate' in item || filter === 'external' ? '' : match.trim())}
            </span>
            {check && !('onActivate' in item) && (
              <span className={compact.check} aria-hidden="true">
                <CheckIcon />
              </span>
            )}
          </Base.Item>
        )}
      </Base.List>
    </>
  )
  if (persistent) return <div className={compact.panel + ' ' + styles.persistent}>{content}</div>
  return (
    <Base.Portal data-workspace-design="">
      <Base.Positioner {...floatingPosition} anchor={anchor} align="start">
        <Base.Popup
          render={<FloatingSurface />}
          className={compact.panel + ' ' + picker.popup + ' ' + styles.popup}
        >
          {content}
        </Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  )
}
