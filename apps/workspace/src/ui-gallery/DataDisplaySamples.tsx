import { useState } from 'react'
import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { SealCheckIcon } from '@phosphor-icons/react/dist/csr/SealCheck'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple'
import type { Locale } from '../i18n/preferences'
import { Button } from '../ui/actions/Actions'
import { Card } from '../ui/components/Card'
import { Divider } from '../ui/components/Layout'
import { Badge, StatusDot } from '../ui/display/Badge'
import { Tag, TagGroup } from '../ui/display/Tag'
import layout from './Containers.module.scss'
import styles from './DataDisplaySamples.module.scss'

type Sample = { locale: Locale }

function Marks({ locale }: Sample) {
  const zh = locale === 'zh'
  return (
    <div className={styles.marks}>
      <section>
        <h2>Badge</h2>
        <div className={styles.line}>
          <span>Soft</span>
          <div>
            <Badge>PNG</Badge>
            <Badge tone="brand" icon={SealCheckIcon}>
              {zh ? '官方' : 'Official'}
            </Badge>
            <Badge tone="info">Beta</Badge>
            <Badge tone="success">{zh ? '可用' : 'Available'}</Badge>
            <Badge tone="warning">{zh ? '待处理' : 'Pending'}</Badge>
            <Badge tone="danger">{zh ? '失败' : 'Failed'}</Badge>
          </div>
        </div>
        <div className={styles.line}>
          <span>Solid</span>
          <div>
            <Badge variant="solid" size="sm" icon={LockSimpleIcon}>
              {zh ? '私人' : 'Private'}
            </Badge>
            <Badge variant="solid" size="sm" tone="brand">
              {zh ? '精选' : 'Featured'}
            </Badge>
            <Badge variant="solid" size="sm" tone="danger">
              {zh ? '异常' : 'Error'}
            </Badge>
          </div>
        </div>
        <div className={styles.line}>
          <span>Subtle</span>
          <div>
            <Badge variant="subtle">WEBP</Badge>
            <Badge variant="subtle" tone="info">
              {zh ? '测试中' : 'In testing'}
            </Badge>
            <Badge variant="subtle" tone="success">
              {zh ? '已完成' : 'Complete'}
            </Badge>
            <Badge variant="subtle" tone="warning">
              {zh ? '容量不足' : 'Low storage'}
            </Badge>
          </div>
        </div>
        <div className={styles.line}>
          <span>{zh ? '计数' : 'Count'}</span>
          <div>
            {[0, 1, 8, 12, 99, 128].map(count => (
              <Badge key={count} count={count} showZero size="sm" />
            ))}
            <Badge count={128} max={99} />
            <Badge count={1248} max={999} variant="solid" />
          </div>
        </div>
      </section>
      <section>
        <h2>StatusDot</h2>
        {(['md', 'sm'] as const).map(size => (
          <div className={styles.line} key={size}>
            <span>{size.toUpperCase()}</span>
            <div>
              <StatusDot size={size} tone="success">
                {zh ? '已同步' : 'Synced'}
              </StatusDot>
              <StatusDot size={size} tone="info">
                {zh ? '正在处理' : 'Processing'}
              </StatusDot>
              <StatusDot size={size} tone="warning">
                {zh ? '等待上传' : 'Queued'}
              </StatusDot>
            </div>
          </div>
        ))}
        <div className={styles.line}>
          <span>{zh ? '连接' : 'Transfer'}</span>
          <div>
            <StatusDot>{zh ? '未连接' : 'Offline'}</StatusDot>
            <StatusDot tone="danger">{zh ? '上传失败' : 'Upload failed'}</StatusDot>
          </div>
        </div>
        <div className={styles.line}>
          <span>{zh ? '独立' : 'Dot only'}</span>
          <div>
            <StatusDot aria-label={zh ? '已暂停' : 'Paused'} />
            <StatusDot tone="brand" aria-label={zh ? '精选' : 'Featured'} />
            <StatusDot tone="info" aria-label={zh ? '正在处理' : 'Processing'} />
            <StatusDot tone="success" aria-label={zh ? '已同步' : 'Synced'} />
            <StatusDot tone="warning" aria-label={zh ? '等待上传' : 'Queued'} />
            <StatusDot tone="danger" aria-label={zh ? '上传失败' : 'Upload failed'} />
          </div>
        </div>
      </section>
    </div>
  )
}

const tags = (labels: string[]) => labels.map(label => ({ id: label, label }))
const subjects = tags([
  'Wolf',
  'Fox',
  'Dragon',
  'Husky',
  'Snow Leopard',
  'Arctic Wolf',
  'Landscape',
  'Photography',
  '壁纸',
  '兽设',
  '插画',
  '风景',
])
const collection = tags(['Northern Lights', '雪原 · Winter', '北海道', '겨울 풍경', '4K / 16:9'])
const files = [
  { name: 'Tundra.webp', items: tags(['Arctic Wolf', 'Winter', 'Snow', '肖像']) },
  { name: 'Fuji.jpg', items: tags(['Landscape', 'Photography', '富士山']) },
]

function Comparison({ locale }: Sample) {
  return (
    <section>
      <h2>Tag</h2>
      <div className={styles.pair}>
        {['A · Neutral Soft', 'B · Subtle Outline'].map((name, i) => (
          <div key={name} className={i === 1 ? styles.outline : undefined} role="group" aria-label={name}>
            <h3 className={layout.label}>{name}</h3>
            <TagGroup items={subjects} locale={locale} />
            <Card className={styles.card} variant="surface">
              <TagGroup items={collection} locale={locale} />
            </Card>
            <div className={styles.files}>
              {files.map(file => (
                <div key={file.name}>
                  <span>{file.name}</span>
                  <TagGroup size="sm" items={file.items} locale={locale} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

const long = 'AuroraBorealisWinterExpedition_2026#North'
const mixed = '冬季野生动物摄影集 · Arctic Wolf 原始素材'
const original = [
  ...subjects,
  ...collection,
  ...tags([
    'Wildlife',
    'Light & Shadow',
    '雲海',
    'Portrait',
    'Macro',
    '旅行',
    'Mountains',
    '모노크롬',
    'Blue hour',
    'Night sky',
    'Moon',
    'Forest',
    '北国の冬',
    'Nature',
    '霧',
    '12月',
    '犬科',
    'Cityscape',
  ]),
]

function Groups({ locale }: Sample) {
  const zh = locale === 'zh'
  const [items, setItems] = useState(original)
  const [detail, setDetail] = useState('')
  const [showLong, setShowLong] = useState(true)
  const removeLabel = (label: string) => (zh ? '移除 ' : 'Remove ') + label
  return (
    <section>
      <div className={layout.inline}>
        <h2>TagGroup</h2>
        <Button
          size="sm"
          variant="ghost"
          icon={<ArrowCounterClockwiseIcon />}
          onClick={() => {
            setItems(original)
            setShowLong(true)
            setDetail('')
          }}
        >
          {zh ? '重置示例' : 'Reset example'}
        </Button>
      </div>
      <div className={styles.examples}>
        <div>
          <h3 className={layout.label}>{zh ? '显示上限' : 'Limited'}</h3>
          <TagGroup label={zh ? '主题' : 'Subjects'} locale={locale} items={subjects} maxVisible={3} />
        </div>
        <div>
          <h3 className={layout.label}>{zh ? '可移除' : 'Removable'}</h3>
          <TagGroup
            label={zh ? '图片标签' : 'Image tags'}
            locale={locale}
            maxVisible={3}
            items={items.map(item => ({
              ...item,
              removeLabel: removeLabel(item.label),
              onRemove: () => setItems(rows => rows.filter(row => row.id !== item.id)),
            }))}
          />
        </div>
        <div>
          <h3 className={layout.label}>{zh ? '查看关联内容' : 'Related images'}</h3>
          <div className={styles.related}>
            {['Wolf', 'Fox', 'Dragon'].map((label, i) => (
              <Tag
                key={label}
                label={label}
                onAction={() => setDetail(label + ' · ' + [32, 18, 7][i] + (zh ? ' 张图片' : ' images'))}
              />
            ))}
            <output>{detail}</output>
          </div>
        </div>
      </div>
      <TagGroup
        locale={locale}
        label={zh ? '长标签' : 'Long tags'}
        maxWidth={196}
        items={[
          ...tags([long, '深冬雪原中的北极狼群与极光下的森林']),
          ...(showLong
            ? [
                {
                  id: mixed,
                  label: mixed,
                  removeLabel: removeLabel(mixed),
                  onRemove: () => setShowLong(false),
                },
              ]
            : []),
        ]}
      />
    </section>
  )
}

function Metadata({ locale }: Sample) {
  const zh = locale === 'zh'
  return (
    <section>
      <h2>{zh ? '图片信息' : 'Image metadata'}</h2>
      <div className={styles.meta}>
        <strong>Arctic Wolf — Winter Portrait.webp</strong>
        <Badge size="sm">WEBP</Badge>
        <span>3840 × 2160</span>
        <span>2.8 MB</span>
        <span>{zh ? '私人上传' : 'Private upload'}</span>
        <StatusDot size="sm" tone="success">
          {zh ? '已同步' : 'Synced'}
        </StatusDot>
      </div>
      <TagGroup
        size="sm"
        locale={locale}
        items={tags(['Wolf', 'Arctic Wolf', 'Winter', 'Portrait', 'Snow'])}
      />
    </section>
  )
}

export function DataDisplaySamples(props: Sample) {
  return (
    <article className={layout.page + ' ' + styles.samples}>
      <h1>Badge, Status &amp; Tag</h1>
      <Marks {...props} />
      <Comparison {...props} />
      <Groups {...props} />
      <Divider decorative subtle />
      <Metadata {...props} />
    </article>
  )
}
