import { CircleNotchIcon } from '@phosphor-icons/react/dist/csr/CircleNotch'
import type { CSSProperties } from 'react'
import styles from './Loading.module.scss'

export type SpinnerProps = {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  color?: 'secondary' | 'currentColor'
  className?: string
}

export function Spinner({ size = 'md', color = 'secondary', className }: SpinnerProps) {
  return (
    <CircleNotchIcon
      aria-hidden="true"
      className={[styles.spinner, className].filter(Boolean).join(' ')}
      data-size={size}
      color={color === 'secondary' ? 'var(--text-secondary)' : color}
    />
  )
}

export type LoadingStateProps = {
  label: string
  hideLabel?: boolean
  centered?: boolean
}

export function LoadingState({ label, hideLabel, centered }: LoadingStateProps) {
  return (
    <span role="status" className={styles.state} data-centered={centered || undefined}>
      <Spinner size={centered ? 'lg' : 'md'} />
      <span className={hideLabel ? styles.hidden : undefined}>{label}</span>
    </span>
  )
}

export type SkeletonProps =
  | { shape?: 'text'; width?: CSSProperties['width'] }
  | { shape: 'circle'; size?: number }
  | {
      shape: 'block'
      width?: CSSProperties['width']
      height?: CSSProperties['height']
      aspectRatio?: CSSProperties['aspectRatio']
      radius?: 'xs' | 'sm' | 'md' | 'lg' | 'none'
    }

export function Skeleton(props: SkeletonProps) {
  const style: CSSProperties = {}
  if (props.shape === 'circle') {
    style.width = style.height = props.size
  } else {
    style.width = props.width
    if (props.shape === 'block') {
      const { height, aspectRatio, radius } = props
      style.height = height ?? (aspectRatio == null ? '100%' : undefined)
      style.aspectRatio = aspectRatio
      if (radius) style.borderRadius = radius === 'none' ? 0 : 'var(--radius-' + radius + ')'
    }
  }
  return (
    <span className={styles.skeleton} aria-hidden="true" data-shape={props.shape ?? 'text'} style={style} />
  )
}
