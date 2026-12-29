import { Button as BaseButton } from '@base-ui/react/button'
import { useContext, type ComponentPropsWithRef, type ReactElement } from 'react'
import { Spinner } from '../feedback/Loading'
import { ButtonGroupContext } from './ButtonGroup'
import styles from './Actions.module.scss'

type ActionProps = ComponentPropsWithRef<'button'> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost'
  tone?: 'neutral' | 'danger'
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  loading?: boolean
}
export type ButtonProps = Omit<ActionProps, 'size'> & {
  size?: Exclude<ActionProps['size'], 'xs'>
  icon?: ReactElement
  trailingIcon?: ReactElement
}
export type IconButtonProps = ActionProps & { 'aria-label': string; children: ReactElement }

function useActionProps(
  {
    variant = 'secondary',
    tone = 'neutral',
    size = 'md',
    loading,
    disabled,
    type = 'button',
    className,
    ...props
  }: ActionProps,
  square = false,
) {
  const group = useContext(ButtonGroupContext)
  const inactive = disabled || group?.disabled
  return {
    ...props,
    type,
    disabled: inactive || loading,
    focusableWhenDisabled: loading && !inactive,
    'aria-busy': loading || props['aria-busy'],
    'data-variant': group?.variant ?? variant,
    'data-tone': group ? 'neutral' : tone,
    'data-size': group?.size ?? size,
    className: [styles.action, square && styles.square, className].filter(Boolean).join(' '),
  }
}

const spinner = <Spinner color="currentColor" />

export function SecondaryLink({ children, ...props }: ComponentPropsWithRef<'a'>) {
  return (
    <a {...props} className={styles.action} data-size="md" data-tone="neutral" data-variant="secondary">
      <span className={styles.label}>{children}</span>
    </a>
  )
}

export function Button({ icon, trailingIcon, children, ...props }: ButtonProps) {
  const button = useActionProps(props)
  const busy = props.loading
  const overlay = busy && !icon && !trailingIcon
  return (
    <BaseButton {...button}>
      {icon && (
        <span className={styles.icon} aria-hidden="true">
          {busy ? spinner : icon}
        </span>
      )}
      <span className={overlay ? styles.hiddenLabel : styles.label}>{children}</span>
      {trailingIcon && (
        <span className={styles.icon} aria-hidden="true">
          {busy && !icon ? spinner : trailingIcon}
        </span>
      )}
      {overlay && <span className={styles.overlay}>{spinner}</span>}
    </BaseButton>
  )
}

export function IconButton({ variant = 'ghost', children, ...props }: IconButtonProps) {
  const button = useActionProps({ ...props, variant }, true)
  if (!props['aria-label']?.trim()) throw new Error('IconButton requires a non-empty aria-label')
  return (
    <BaseButton {...button}>
      <span className={styles.icon} aria-hidden="true">
        {props.loading ? spinner : children}
      </span>
    </BaseButton>
  )
}
