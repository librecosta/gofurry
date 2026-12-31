import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cropStyle, ratio, variant, type Cover, type Device } from './framing'
import s from './profile.module.scss'

export function assetURL(uid: number, cover: Cover, side: number, privateView: boolean) {
  return (
    '/api/v1/' + (privateView ? 'me/cover/' : 'profile-cover/') + uid + '/' + cover.asset + '/' + side
  )
}

export function Banner({
  uid,
  cover,
  avatar,
  children,
  privateView = false,
}: {
  uid: number
  cover?: Cover | null
  avatar?: string
  children?: ReactNode
  privateView?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, resize] = useState({ width: 0, height: 0, dpr: 1, mobile: false })
  const [failed, fail] = useState('')
  const [blurError, hide] = useState<string>()
  useLayoutEffect(() => {
    const node = ref.current!
    const measure = () =>
      resize({
        width: node.clientWidth,
        height: node.clientHeight,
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
  const aspect = !privateView && size.height && size.width ? size.width / size.height : ratio[device]
  const frame = cover?.framing[device]
  const src =
    cover && frame && size.width
      ? assetURL(uid, cover, variant(cover, device, frame, size.width, size.dpr, aspect), privateView)
      : ''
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
      {src && cover && frame && failed !== src ? (
        <img
          className={s.image}
          style={cropStyle(cover, device, frame, aspect)}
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
