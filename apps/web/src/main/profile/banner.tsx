import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cropStyle, ratio, variant, type Cover, type Device } from './framing'
import s from './profile.module.scss'

export type PublishedCover = Record<Device, string>

export function editorURL(uid: number, cover: Cover, side: number) {
  return '/api/v1/me/cover/' + uid + '/' + cover.asset + '/' + side
}

export function Banner({
  uid,
  cover,
  avatar,
  children,
  privateView = false,
}: {
  uid: number
  cover?: Cover | PublishedCover | null
  avatar?: string
  children?: ReactNode
  privateView?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, resize] = useState({ width: 0, dpr: 1, mobile: false })
  const [failed, fail] = useState('')
  const [blurError, hide] = useState<string>()
  useLayoutEffect(() => {
    const node = ref.current!
    const measure = () =>
      resize({
        width: node.clientWidth,
        dpr: window.devicePixelRatio || 1,
        mobile: !privateView && window.matchMedia('(max-width: 680px)').matches,
      })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [privateView])
  const device: Device = size.mobile ? 'mobile' : 'desktop'
  const source = privateView && cover && 'framing' in cover ? cover : null
  const frame = source?.framing[device]
  const src = source && frame && size.width
    ? editorURL(uid, source, variant(source, device, frame, size.width, size.dpr))
    : cover && 'desktop' in cover && size.width ? cover[device] : ''
  return (
    <div
      ref={ref}
      className={s.banner}
      data-public={!privateView || undefined}
      style={privateView ? { aspectRatio: ratio[device] } : undefined}
      data-palette={uid % 6}
      data-device={device}
    >
      {!privateView && (
        <div aria-hidden style={{ gridArea: '1 / 1', width: '100%', aspectRatio: ratio[device] }} />
      )}
      {src && failed !== src ? (
        <img
          className={s.image}
          style={source && frame ? cropStyle(source, device, frame) : { width: '100%', height: '100%', objectFit: 'cover' }}
          alt=""
          src={src}
          onError={() => fail(src)}
        />
      ) : (
        avatar &&
        avatar !== blurError && (
          <img className={s.blur} src={avatar} alt="" onError={() => hide(avatar)} />
        )
      )}
      <div className={s.shade} />
      {children}
    </div>
  )
}
