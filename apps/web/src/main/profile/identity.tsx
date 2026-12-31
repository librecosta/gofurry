import { useContext, useState } from 'react'
import { LinkIcon } from '@phosphor-icons/react/dist/ssr/Link'
import { CalendarBlankIcon } from '@phosphor-icons/react/dist/ssr/CalendarBlank'
import { externalURL } from '../../external-url'
import { ExternalLink } from '../../external-links'
import { FollowButton, Relations, useFollowSync, type Relationship } from './relations'
import { CopyIcon } from '@phosphor-icons/react/dist/ssr/Copy'
import { Avatar } from '../../account/avatar'
import { CurrentAccount } from '../../account/current'
import { accountText } from '../../account/profile'
import { type Author, useCommunity } from '../community/client'
import { IconButton } from '../ui/actions'
import { Tooltip } from '../ui/overlays'
import { ImageViewer } from '../ui/image-viewer'
import { useToast } from '../ui/toast'
import { MembershipBadge } from '../account/membership'
import { Banner } from './banner'
import { CoverManager, ProfileActions } from './manager'
import type { Cover } from './framing'
import s from './public.module.scss'

export type Tab = 'reviews' | 'contributions'
export type Identity = Relationship & {
  website?: string
  author: Author
  joined: string
  cover: Cover | null
  bio: string | null
  site_reviews?: number
  site_contributions?: number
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
  refresh,
}: {
  data: Identity
  preview: boolean
  refresh: () => void
}) {
  const { t, locale, zh } = useCommunity()
  const profile = useContext(CurrentAccount)?.entry.profile
  const toast = useToast()
  const { author, joined, bio, cover } = data
  const notify = useFollowSync(refresh)
  const own = profile?.uid === author.uid
  const name = author.name === 'UID ' + author.uid ? t('用户 ', 'User ') + author.uid : author.name
  const medium = author.avatar?.replace(/64\.webp$/, '256.webp')
  const when =
    joined &&
    new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(
      new Date(joined + '-01T00:00:00Z'),
    )
  const website = data.website && externalURL(data.website)
  const [change, update] = useState<{ base: Identity; edge: Relationship }>()
  const edge = change?.base === data ? { ...data, ...change.edge } : data
  const copyLabel = accountText[locale].copy
  async function copy(value: string, title: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast({ tone: 'success', title })
    } catch {
      toast({ tone: 'danger', title: t('复制失败', 'Could not copy') })
    }
  }
  return (
    <Banner uid={author.uid} cover={cover} avatar={medium}>
      <div className={s.header}>
        <div className={s.tools}>
          {!own && !preview && data.follower_count !== undefined && (
            <FollowButton
              banner
              uid={author.uid}
              name={name}
              edge={edge}
              changed={(_, next) => {
                update({ base: data, edge: next })
                notify()
              }}
            />
          )}
          {own && !preview ? (
            <CoverManager profile={profile} onChanged={refresh} />
          ) : (
            <ProfileActions
              uid={author.uid}
              name={name}
              available={
                own || preview
                  ? undefined
                  : ([
                      author.avatar && 'avatar',
                      author.name !== 'UID ' + author.uid && 'name',
                      cover && 'cover',
                      bio && 'bio',
                      website && 'website',
                      'behavior',
                    ].filter(Boolean) as string[])
              }
            />
          )}
        </div>
        <div className={s.identity}>
          <Portrait author={author} medium={medium} />
          <div className={s.details}>
            <div className={s.name}>
              <h1 dir="auto">{name}</h1>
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
          </div>
          {data.following_count !== undefined && (
            <div className={s.stats}>
              <Relations notify={notify} uid={author.uid} counts={edge} preview={preview} />
            </div>
          )}
          {bio && <p dir="auto">{bio}</p>}
          <div className={s.meta}>
            {website && (
              <ExternalLink href={website.href} target="_blank" rel="noopener noreferrer nofollow ugc">
                <LinkIcon />
                <span dir="ltr">
                  {website.host}
                  {website.pathname === '/' ? '' : website.pathname}
                </span>
              </ExternalLink>
            )}
            {when && (
              <time dateTime={joined}>
                <CalendarBlankIcon />
                {zh ? when + '加入' : 'Joined ' + when}
              </time>
            )}
          </div>
          <div className={s.badges}>
            <MembershipBadge publicView tier={author.tier} />
          </div>
        </div>
      </div>
    </Banner>
  )
}
