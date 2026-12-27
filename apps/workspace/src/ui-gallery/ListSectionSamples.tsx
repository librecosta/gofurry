import { useState } from 'react'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { Button, IconButton } from '../ui/actions/Actions'
import { Switch } from '../ui/choices/Choices'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { Avatar } from '../ui/display/Avatar'
import { AvatarGroup } from '../ui/display/AvatarGroup'
import { Badge, StatusDot } from '../ui/display/Badge'
import { DataList, DataRow } from '../ui/display/DataRow'
import { List, ListItem } from '../ui/display/List'
import { ListSection } from '../ui/display/ListSection'
import { TagGroup } from '../ui/display/Tag'
import { Tooltip } from '../ui/floating/Tooltip'
import type { Example } from './ListSamples'
import { members } from './previews/members'
import styles from './ListSamples.module.scss'

const filename = 'Arctic Wolf — Winter Portrait.webp'
const source =
  'https://example.org/photography/arctic-wolf/winter-portrait/ArcticWolfWinterPortraitNorthernTundraCollection2026.webp'
const tags = ['Wolf', 'Winter', 'Portrait', 'Arctic Wolf', 'Snow', '北境', '雪原'].map(label => ({
  id: label,
  label,
}))

function Metadata({ zh, onAction }: Example) {
  const locale = zh ? 'zh' : 'en'
  const contributors = zh ? '贡献者' : 'Contributors'
  const copy = (value: string, label: string) => {
    async function write() {
      try {
        await navigator.clipboard.writeText(value)
        onAction(zh ? '已复制' : 'Copied')
      } catch {
        onAction(
          zh ? '复制失败，请选择文字后手动复制。' : 'Could not copy. Select the text and copy it manually.',
        )
      }
    }
    return (
      <Tooltip label={label}>
        <IconButton size="sm" aria-label={label} onClick={write}>
          <CopyIcon />
        </IconButton>
      </Tooltip>
    )
  }
  return (
    <div className={styles.details}>
      <div>
        <ListSection
          title={zh ? '基本信息' : 'Basic information'}
          action={
            <StatusDot size="sm" tone="success">
              {zh ? '已同步' : 'Synced'}
            </StatusDot>
          }
        >
          <DataList>
            <DataRow
              label={zh ? '文件名' : 'File name'}
              action={copy(filename, zh ? '复制文件名' : 'Copy file name')}
            >
              {filename}
            </DataRow>
            <DataRow label={zh ? '文件格式' : 'Format'}>
              <Badge size="sm">WebP</Badge>
            </DataRow>
            <DataRow label={zh ? '图片尺寸' : 'Dimensions'}>3840 × 2160</DataRow>
            <DataRow label={zh ? '文件大小' : 'File size'}>2.8 MB</DataRow>
          </DataList>
        </ListSection>
        <ListSection title={zh ? '来源信息' : 'Source information'}>
          <DataList>
            <DataRow label={zh ? '来源' : 'Source'}>{zh ? '私人上传' : 'Private upload'}</DataRow>
            <DataRow label={zh ? '作者' : 'Author'}>
              <span className={styles.author}>
                <Avatar size="sm" avatar={members[0].avatar} />
                Faolan
              </span>
            </DataRow>
            <DataRow label={contributors}>
              <AvatarGroup
                label={contributors}
                locale={locale}
                members={members.slice(0, 6)}
                maxVisible={4}
                size="sm"
              />
            </DataRow>
            <DataRow
              layout="stacked"
              label={zh ? '来源链接' : 'Source URL'}
              action={copy(source, zh ? '复制来源链接' : 'Copy source URL')}
            >
              <a className={styles.source} href={source} target="_blank" rel="noreferrer">
                {source}
              </a>
            </DataRow>
          </DataList>
        </ListSection>
      </div>
      <div className={styles.narrow} data-surface="subtle">
        <ListSection title={zh ? '整理信息' : 'Organization'}>
          <DataList>
            <DataRow label={zh ? '存储位置' : 'Location'}>
              {zh ? '私人图库 / 壁纸 / Desktop' : 'Private gallery / Wallpapers / Desktop'}
            </DataRow>
            <DataRow label={zh ? '添加时间' : 'Added'}>
              <time dateTime="2026-12-27T10:30">2026-12-27 10:30</time>
            </DataRow>
            <DataRow layout="stacked" label={zh ? '标签' : 'Tags'}>
              <TagGroup size="sm" items={tags} maxVisible={4} locale={locale} />
            </DataRow>
            <DataRow layout="stacked" label={zh ? '描述' : 'Description'}>
              {zh
                ? '雪原边缘，北极狼回头望向镜头。选自冬季野生动物肖像系列。'
                : 'An Arctic wolf looks back at the camera on the edge of a snowfield. From the winter wildlife portrait series.'}
            </DataRow>
          </DataList>
        </ListSection>
      </div>
    </div>
  )
}

function Preferences({ zh, onAction }: Example) {
  const [preview, setPreview] = useState(true)
  const [sizes, setSizes] = useState(false)
  const previewLabel = zh ? '显示缩略图' : 'Show thumbnails'
  const sizeLabel = zh ? '显示文件大小' : 'Show file sizes'
  const shortcuts = zh ? '键盘快捷键' : 'Keyboard shortcuts'
  return (
    <div>
      <ListSection
        title={zh ? '显示' : 'Display'}
        description={zh ? '更改仅在此示例中生效。' : 'Changes apply to this example only.'}
        action={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setPreview(true)
              setSizes(false)
            }}
          >
            {zh ? '恢复默认' : 'Restore defaults'}
          </Button>
        }
      >
        <List>
          <ListItem
            title={previewLabel}
            description={zh ? '在文件名前显示小图预览。' : 'Preview images next to file names.'}
            trailing={
              <Switch size="sm" aria-label={previewLabel} checked={preview} onCheckedChange={setPreview} />
            }
          />
          <ListItem
            title={sizeLabel}
            trailing={<Switch size="sm" aria-label={sizeLabel} checked={sizes} onCheckedChange={setSizes} />}
          />
        </List>
      </ListSection>
      <ListSection title={zh ? '快捷操作' : 'Quick actions'}>
        <List>
          <ListItem
            title={shortcuts}
            onClick={() => onAction(shortcuts)}
            metadata={<CaretRightIcon size={14} aria-hidden="true" />}
          />
          <ListItem
            title={zh ? '默认文件夹' : 'Default folder'}
            trailing={
              <Button size="sm" variant="ghost" onClick={() => onAction(zh ? '选择文件夹' : 'Choose folder')}>
                {zh ? '更改' : 'Change'}
              </Button>
            }
          />
        </List>
      </ListSection>
    </div>
  )
}

export function ListSectionSamples(props: Example) {
  const { zh } = props
  const [view, setView] = useState<'metadata' | 'settings'>('metadata')
  return (
    <section>
      <div className={styles.toolbar}>
        <h2>DataRow &amp; ListSection</h2>
        <SegmentedControl
          size="sm"
          aria-label={zh ? '分组示例' : 'Section example'}
          value={view}
          onValueChange={setView}
          options={[
            { value: 'metadata', label: zh ? '图片信息' : 'Metadata' },
            { value: 'settings', label: zh ? '偏好设置' : 'Preferences' },
          ]}
        />
      </div>
      {view === 'metadata' ? <Metadata {...props} /> : <Preferences {...props} />}
    </section>
  )
}
