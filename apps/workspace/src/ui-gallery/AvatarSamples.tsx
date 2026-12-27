import { useState } from 'react'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import type { Locale } from '../i18n/preferences'
import { Button } from '../ui/actions/Actions'
import { Card } from '../ui/components/Card'
import { Divider } from '../ui/components/Divider'
import { Avatar, avatarSizes, type AvatarSize } from '../ui/display/Avatar'
import { AvatarGroup, type AvatarMember } from '../ui/display/AvatarGroup'
import { FloatingSurface } from '../ui/floating/FloatingSurface'
import { Menu, MenuItem } from '../ui/floating/Menu'
import { Tooltip } from '../ui/floating/Tooltip'
import { useClippedLabel } from '../ui/navigation/useClippedLabel'
import { memberIdentity } from './MemberIdentity'
import { members, sample } from './previews/members'
import layout from './Containers.module.scss'
import styles from './AvatarSamples.module.scss'

const fox = members[0].avatar
const invalid = sample('data:image/webp;base64,AA==')
const sizes = Object.keys(avatarSizes) as AvatarSize[]
type SampleProps = { locale: Locale }

function Basics({ locale }: SampleProps) {
  const zh = locale === 'zh'
  return (
    <>
      <div className={styles.basics}>
        <section>
          <h2>{zh ? '尺寸' : 'Sizes'}</h2>
          <div className={styles.ladder}>
            {sizes.map(size => (
              <figure key={size}>
                <Avatar avatar={fox} size={size} />
                <figcaption>{size.toUpperCase()}</figcaption>
              </figure>
            ))}
          </div>
        </section>
        <section>
          <h2>{zh ? '形状' : 'Shapes'}</h2>
          <div className={styles.ladder}>
            {(['circle', 'soft-square', 'square'] as const).map((shape, i) => (
              <figure key={shape}>
                <Avatar shape={shape} size="xl" />
                <figcaption>{['Circle', 'Soft Square', 'Square'][i]}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      </div>
      <section>
        <h2>{zh ? '资源状态' : 'Image states'}</h2>
        <div className={styles.states}>
          <figure>
            <Avatar avatar={fox} />
            <figcaption>{zh ? '已加载' : 'Loaded'}</figcaption>
          </figure>
          <figure>
            <Avatar />
            <figcaption>{zh ? '默认 Amber' : 'Default Amber'}</figcaption>
          </figure>
          <figure>
            <Avatar loading />
            <figcaption>{zh ? '加载中' : 'Loading'}</figcaption>
          </figure>
          <figure>
            <Avatar avatar={invalid} />
            <figcaption>{zh ? '加载失败' : 'Load failed'}</figcaption>
          </figure>
          <figure>
            <Avatar anonymous />
            <figcaption>{zh ? '匿名' : 'Anonymous'}</figcaption>
          </figure>
        </div>
      </section>
    </>
  )
}

function Groups({ locale, select }: { locale: Locale; select: (member: AvatarMember) => void }) {
  const zh = locale === 'zh'
  return (
    <section>
      <h2>AvatarGroup</h2>
      <div className={styles.pair}>
        <div className={styles.line}>
          <span>MD · {zh ? '页面' : 'Canvas'}</span>
          <AvatarGroup
            locale={locale}
            label="AvatarGroup MD"
            members={members.slice(0, 8)}
            maxVisible={4}
            onMemberClick={select}
            renderMemberDetails={memberIdentity}
          />
        </div>
        <Card size="sm" variant="surface" padding="none">
          <div className={styles.line}>
            <span>LG · {zh ? '卡片' : 'Card'}</span>
            <AvatarGroup locale={locale} label="AvatarGroup LG" size="lg" members={members.slice(0, 5)} />
          </div>
        </Card>
        <div className={styles.line} data-surface="subtle">
          <span>SM · {zh ? '次级' : 'Subtle'}</span>
          <AvatarGroup locale={locale} label="AvatarGroup SM" size="sm" members={members.slice(0, 3)} />
        </div>
        <FloatingSurface className={styles.line}>
          <span>MD · {zh ? '浮层' : 'Floating'}</span>
          <AvatarGroup locale={locale} label="AvatarGroup Floating" members={members.slice(0, 4)} />
        </FloatingSurface>
      </div>
    </section>
  )
}

export function AvatarSamples({ locale }: SampleProps) {
  const zh = locale === 'zh'
  const [author, select] = useState(members[0])
  const contributorsList = [
    ...members.slice(0, -3),
    { ...members[13], avatar: invalid },
    { id: 'guest', name: zh ? '匿名用户' : 'Anonymous', anonymous: true },
    { ...members[15], avatar: undefined, subtitle: undefined },
  ]
  const [caption, clipped] = useClippedLabel(author.name)
  const contributors = zh ? '贡献者' : 'Contributors'
  return (
    <article className={layout.page + ' ' + styles.samples}>
      <h1>Avatar</h1>
      <Basics locale={locale} />
      <Divider decorative subtle />
      <Groups locale={locale} select={select} />
      <section>
        <h2>{zh ? '作者与贡献者' : 'Author and contributors'}</h2>
        <div className={styles.details}>
          <div className={styles.byline}>
            <Avatar avatar={author.avatar} anonymous={author.anonymous} />
            <div className={styles.identity}>
              <Tooltip label={author.name} disabled={!clipped}>
                <strong ref={caption} dir="auto">
                  {author.name}
                </strong>
              </Tooltip>
              <span className={layout.meta}>
                {zh ? '作者' : 'Author'}
                {author.subtitle && ' · ' + author.subtitle}
              </span>
            </div>
          </div>
          <div className={styles.byline}>
            <AvatarGroup
              locale={locale}
              members={contributorsList}
              maxVisible={3}
              label={contributors}
              onMemberClick={select}
              renderMemberDetails={memberIdentity}
            />
            <span>
              {contributorsList.length} {zh ? '位贡献者' : 'contributors'}
            </span>
          </div>
          <div className={styles.byline}>
            <Menu
              label={zh ? '切换作者' : 'Switch author'}
              trigger={
                <Button
                  variant="ghost"
                  icon={<Avatar avatar={author.avatar} size="sm" anonymous={author.anonymous} />}
                  trailingIcon={<CaretDownIcon />}
                >
                  <span className={styles.shortName}>{author.name}</span>
                </Button>
              }
            >
              {members.slice(0, 5).map(member => (
                <MenuItem key={member.id} label={member.name} onClick={() => select(member)} />
              ))}
            </Menu>
            <span>{zh ? '· 作品集' : '· Portfolio'}</span>
          </div>
        </div>
      </section>
    </article>
  )
}
