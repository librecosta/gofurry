import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Avatar } from '../../account/avatar'
import { useCommunity, type Author } from '../community/client'
import { date, MembershipBadge } from '../account/membership'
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
  const frame = cover?.framing[device]
  const src =
    cover && frame && size.width
      ? assetURL(uid, cover, variant(cover, device, frame, size.width, size.dpr), privateView)
      : ''
  return (
    <div
      ref={ref}
      className={s.banner}
      style={{ aspectRatio: ratio[device] }}
      data-palette={uid % 6}
      data-device={device}
    >
      {src && cover && frame && failed !== src ? (
        <img
          className={s.image}
          style={cropStyle(cover, device, frame)}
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

export function ProfileBanner({
  author,
  cover,
  bio,
  joined,
}: {
  author: Author
  cover?: Cover | null
  bio?: string | null
  joined?: string
}) {
  const { locale, t } = useCommunity()
  const avatar = author.avatar
  const photos = avatar
    ? {
        small: avatar,
        medium: avatar.replace(/64\.webp$/, '256.webp'),
        large: avatar.replace(/64\.webp$/, '512.webp'),
      }
    : null
  return (
    <>
      <div className={s.hero}>
        <Banner uid={author.uid} cover={cover} avatar={photos?.medium}>
          <div className={s.identity}>
            <Avatar avatar={photos} size={84} shape="soft-square" />
            <div>
              <div className={s.name}>
                <strong dir="auto">{author.name}</strong>
                <MembershipBadge publicView tier={author.tier} />
              </div>
              <div className={s.meta}>
                UID {author.uid}
                {joined && (
                  <time dateTime={joined}>
                    {t('加入于 ', 'Joined ')}
                    {date(joined, locale)}
                  </time>
                )}
              </div>
            </div>
          </div>
        </Banner>
      </div>
      {bio && (
        <p dir="auto" className={s.bio}>
          {bio}
        </p>
      )}
    </>
  )
}
