import { useState } from 'react'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import type { Locale } from '../i18n/preferences'
import { Button } from '../ui/actions/Actions'
import { Card } from '../ui/components/Card'
import { Divider } from '../ui/components/Layout'
import { Avatar, avatarSizes, type AvatarSize } from '../ui/display/Avatar'
import { AvatarGroup, type AvatarMember } from '../ui/display/AvatarGroup'
import { FloatingSurface } from '../ui/floating/FloatingSurface'
import { Menu, MenuItem } from '../ui/floating/Menu'
import { Tooltip } from '../ui/floating/Tooltip'
import { useClippedLabel } from '../ui/navigation/useClippedLabel'
import { photos } from './previews/photos'
import layout from './Containers.module.scss'
import styles from './AvatarSamples.module.scss'

function sample(src: string) {
  return { small: src, medium: src, large: src }
}
const names = [
  '北辰',
  'Haru',
  '小森',
  'Lumi',
  '青岚 · Aozora — Field Notes from Hokkaido',
  '은하',
  'Noor',
  '凪',
  'Sorrel',
  '雨霁',
  'Yuki',
  'Kaya',
  'Sasha',
  '林间',
  'Akira',
  'Ember',
]
const members: AvatarMember[] = [0, 1, 12, 9, 6, 13, 3, 11, 15, 4, 10, 7, 2, 5, 8, 14].map((index, i) => ({
  id: photos[index].name,
  name: names[i],
  avatar: sample(photos[index].src),
  subtitle: '@' + photos[index].name,
}))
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
        {['A · Stacked', 'B · Separated'].map((title, index) => {
          const shared = { locale, className: index === 0 ? styles.stacked : undefined }
          return (
            <div key={title} className={layout.stack}>
              <h3>{title}</h3>
              <div className={styles.line}>
                <span>MD · {zh ? '页面' : 'Canvas'}</span>
                <AvatarGroup
                  {...shared}
                  label={title + ' MD'}
                  members={members.slice(0, 8)}
                  maxVisible={4}
                  onMemberClick={select}
                />
              </div>
              <Card size="sm" variant="surface" padding="none">
                <div className={styles.line}>
                  <span>LG · {zh ? '卡片' : 'Card'}</span>
                  <AvatarGroup {...shared} label={title + ' LG'} size="lg" members={members.slice(0, 5)} />
                </div>
              </Card>
              <div className={styles.line} data-surface="subtle">
                <span>SM · {zh ? '次级' : 'Subtle'}</span>
                <AvatarGroup {...shared} label={title + ' SM'} size="sm" members={members.slice(0, 3)} />
              </div>
              <FloatingSurface className={styles.line}>
                <span>MD · {zh ? '浮层' : 'Floating'}</span>
                <AvatarGroup {...shared} label={title + ' Floating'} members={members.slice(0, 4)} />
              </FloatingSurface>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function AvatarSamples({ locale }: SampleProps) {
  const zh = locale === 'zh'
  const [author, select] = useState(members[0])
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
            <Avatar avatar={author.avatar} />
            <div className={styles.identity}>
              <Tooltip label={author.name} disabled={!clipped}>
                <strong ref={caption} dir="auto">
                  {author.name}
                </strong>
              </Tooltip>
              <span className={layout.meta}>
                {zh ? '作者' : 'Author'} · {author.subtitle}
              </span>
            </div>
          </div>
          <div className={styles.byline}>
            <AvatarGroup
              locale={locale}
              members={members}
              maxVisible={3}
              label={contributors}
              onMemberClick={select}
            />
            <span>
              {members.length} {zh ? '位贡献者' : 'contributors'}
            </span>
          </div>
          <div className={styles.byline}>
            <Menu
              label={zh ? '切换作者' : 'Switch author'}
              trigger={
                <Button
                  variant="ghost"
                  icon={<Avatar avatar={author.avatar} size="sm" />}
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
