import { useContext, useState } from 'react'
import { ShareNetworkIcon } from '@phosphor-icons/react/dist/ssr/ShareNetwork'
import { CopyIcon } from '@phosphor-icons/react/dist/ssr/Copy'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { Avatar } from '../../account/avatar'
import { CurrentAccount } from '../../account/current'
import { accountPath, accountText } from '../../account/profile'
import { MembershipBadge } from '../account/membership'
import { type Author, useCommunity } from '../community/client'
import { publicPath } from '../community/visibility'
import { IconButton, IconLink } from '../ui/actions'
import { Tooltip } from '../ui/overlays'
import { ImageViewer } from '../ui/image-viewer'
import { useToast } from '../ui/toast'
import { Banner } from './banner'
import { CoverManager } from './manager'
import type { Cover } from './framing'
import s from './public.module.scss'

export type Tab = 'reviews' | 'contributions'
export type Identity = {
  author: Author
  joined: string
  cover: Cover | null
  bio: string | null
  reviews?: number
  contributions?: number
}

function Portrait({ author, medium }: { author: Author; medium?: string }) {
  const { t } = useCommunity()
  const [open, show] = useState(false)
  const [failed, fail] = useState(false)
  const [attempt, retry] = useState(0)
  if (!author.avatar || !medium) return <Avatar size={116} className={s.avatar} />
  const large = author.avatar.replace(/64\.webp$/, '512.webp')
  const label = t('查看头像', 'View avatar')
  return (
    <>
      <button className={s.portrait} type="button" aria-label={label} onClick={() => show(true)}>
        <Avatar size={116} className={s.avatar} avatar={{ small: author.avatar, medium, large }} />
      </button>
      {open && (
        <ImageViewer
          key={attempt}
          alt={label}
          src={large}
          count={1}
          index={0}
          onSelect={() => {}}
          onClose={() => {
            show(false)
            fail(false)
          }}
          error={failed}
          onError={() => fail(true)}
          retry={() => {
            fail(false)
            retry((x) => x + 1)
          }}
        />
      )}
    </>
  )
}

export function ProfileHeader({
  data,
  preview,
  choose,
  refresh,
}: {
  data: Identity
  preview: boolean
  choose: (tab: Tab) => void
  refresh: () => void
}) {
  const { t, locale, zh } = useCommunity()
  const profile = useContext(CurrentAccount)?.entry.profile
  const toast = useToast()
  const { author, joined, bio, cover } = data
  const own = profile?.uid === author.uid
  const name = author.name === 'UID ' + author.uid ? t('用户 ', 'User ') + author.uid : author.name
  const medium = author.avatar?.replace(/64\.webp$/, '256.webp')
  const when =
    joined &&
    new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(
      new Date(joined + '-01T00:00:00Z'),
    )
  const shareLabel = t('分享主页', 'Share profile')
  const back = t('返回个人中心', 'Back to my account')
  const copyLabel = accountText[locale].copy
  async function copy(value: string, title: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast({ tone: 'success', title })
    } catch {
      toast({ tone: 'danger', title: t('复制失败', 'Could not copy') })
    }
  }
  async function share() {
    const url = new URL(publicPath(locale, author.uid), location.origin).href
    if (navigator.share) {
      try {
        await navigator.share({ url, title: name + ' · GoFurry' })
        return
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return
      }
    }
    await copy(url, t('主页链接已复制', 'Profile link copied'))
  }
  return (
    <Banner uid={author.uid} cover={cover} avatar={medium}>
      <div className={s.header}>
        <div className={s.tools}>
          {preview && own && (
            <Tooltip
              trigger={
                <IconLink aria-label={back} href={accountPath(locale, 'profile') + '?tab=public'}>
                  <ArrowLeftIcon />
                </IconLink>
              }
            >
              {back}
            </Tooltip>
          )}
          <Tooltip
            trigger={
              <IconButton aria-label={shareLabel} onClick={share}>
                <ShareNetworkIcon />
              </IconButton>
            }
          >
            {shareLabel}
          </Tooltip>
          {own && !preview && <CoverManager profile={profile} onChanged={refresh} />}
        </div>
        <div className={s.identity}>
          <Portrait author={author} medium={medium} />
          <div className={s.details}>
            <div className={s.name}>
              <h1 dir="auto">{name}</h1>
              <MembershipBadge publicView tier={author.tier} />
            </div>
            <div className={s.uid}>
              UID {author.uid}
              <Tooltip
                trigger={
                  <IconButton
                    aria-label={copyLabel}
                    onClick={() => copy(String(author.uid), t('UID 已复制', 'UID copied'))}
                  >
                    <CopyIcon />
                  </IconButton>
                }
              >
                {copyLabel}
              </Tooltip>
            </div>
            {when && <time dateTime={joined}>{zh ? when + '加入' : 'Joined ' + when}</time>}
          </div>
          {(data.reviews !== undefined || data.contributions !== undefined) && (
            <div className={s.stats}>
              {(['reviews', 'contributions'] as const).map(
                (tab) =>
                  data[tab] !== undefined && (
                    <button key={tab} type="button" onClick={() => choose(tab)}>
                      <strong>{data[tab].toLocaleString(locale)}</strong>
                      {tab === 'reviews' ? t('评价', 'Reviews') : t('贡献', 'Contributions')}
                    </button>
                  ),
              )}
            </div>
          )}
          {bio && <p dir="auto">{bio}</p>}
        </div>
      </div>
    </Banner>
  )
}
