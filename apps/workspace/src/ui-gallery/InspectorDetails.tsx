import { memo, useState, type RefObject } from 'react'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { Button, IconButton } from '../ui/actions/Actions'
import { Inspector, inspectorWidths } from '../ui/components/Inspector'
import { Avatar } from '../ui/display/Avatar'
import { AvatarGroup } from '../ui/display/AvatarGroup'
import { Badge, StatusDot } from '../ui/display/Badge'
import { DataList, DataRow } from '../ui/display/DataRow'
import { ListSection } from '../ui/display/ListSection'
import { TagGroup } from '../ui/display/Tag'
import { useToast } from '../ui/feedback/Toast'
import { Menu, MenuCheckboxItem, MenuItem, MenuSeparator } from '../ui/floating/Menu'
import { CopyValue } from './CopyValue'
import { members } from './previews/members'
import { photos } from './previews/photos'
import styles from './InspectorSample.module.scss'

export const filename = 'Red Fox — Sunset Ridge.webp'
const source =
  'https://example.org/illustrations/sunset-ridge/AlpineLandscapesAutumnForestRedFoxSunsetRidge2026.webp'
const tags = ['Fox', 'Sunset', 'Mountains', 'Red Fox', 'Forest', 'Landscape', '黄昏', '夕焼け'].map(
  label => ({ id: label, label }),
)

const Properties = memo(function Properties({ zh, long }: { zh: boolean; long: boolean }) {
  const locale = zh ? 'zh' : 'en'
  const contributors = zh ? '贡献者' : 'Contributors'
  const name = long
    ? '秋日山野与赤狐 · 夕焼けの稜線 · 가을 산맥 — RedFoxAutumnForestGoldenHourLandscapeCollection2026.webp'
    : filename
  const toast = useToast()
  const notify = (message: string) => toast.show({ id: 'copy', message })
  return (
    <>
      <img
        className={styles.preview}
        src={photos[0].src}
        alt=""
        width={photos[0].width}
        height={photos[0].height}
        draggable={false}
      />
      <div className={styles.name}>
        <strong>{name}</strong>
        <CopyValue zh={zh} value={name} label={zh ? '复制文件名' : 'Copy file name'} onAction={notify} />
      </div>
      <ListSection
        title={zh ? '基本信息' : 'Basic information'}
        action={
          <StatusDot size="sm" tone="success">
            {zh ? '已同步' : 'Synced'}
          </StatusDot>
        }
      >
        <DataList className={styles.properties} stackOnNarrow={false}>
          <DataRow label={zh ? '文件格式' : 'Format'}>
            <Badge size="sm">WebP</Badge>
          </DataRow>
          <DataRow label={zh ? '图片尺寸' : 'Dimensions'}>3840 × 2160</DataRow>
          <DataRow label={zh ? '文件大小' : 'File size'}>2.8 MB</DataRow>
          <DataRow label={zh ? '添加时间' : 'Added'}>
            <time dateTime="2026-12-27T10:30">2026-12-27 10:30</time>
          </DataRow>
          <DataRow label={zh ? '存储位置' : 'Location'}>
            {zh ? '私人图库' : 'Private gallery'} / Desktop
          </DataRow>
        </DataList>
      </ListSection>
      <ListSection title={zh ? '来源信息' : 'Source information'}>
        <DataList className={styles.properties} stackOnNarrow={false}>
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
            action={
              <CopyValue
                value={source}
                zh={zh}
                label={zh ? '复制来源链接' : 'Copy source URL'}
                onAction={notify}
              />
            }
          >
            {source}
          </DataRow>
        </DataList>
      </ListSection>
      <ListSection title={zh ? '标签' : 'Tags'}>
        <TagGroup size="sm" items={tags} maxVisible={5} locale={locale} />
      </ListSection>
      <ListSection title={zh ? '描述' : 'Description'}>
        {zh
          ? '夕阳落向山脊，赤狐迎着暮色望向远方。远山的轮廓逐渐淡入晚霞，几只飞鸟掠过天际。这幅横向插画以暖色的天空衬托深蓝的山谷。'
          : 'A red fox at dusk, framed by layers of mountain ridges. A small flock crosses the sunset sky. The last warm light above the peaks contrasts with the deep blue valley.'}
      </ListSection>
    </>
  )
})

type Props = {
  id: string
  zh: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  maxWidth: number
  surface: 'canvas' | 'shell'
  triggerRef: RefObject<HTMLButtonElement | null>
}

export function InspectorDetails({ zh, maxWidth, ...panel }: Props) {
  const [width, setWidth] = useState<number>(inspectorWidths.initial)
  const [footer, setFooter] = useState(false)
  const [long, setLong] = useState(false)
  const toast = useToast()
  const options = zh ? '面板选项' : 'Panel options'
  return (
    <Inspector
      {...panel}
      locale={zh ? 'zh' : 'en'}
      title={zh ? '图片信息' : 'Image information'}
      width={width}
      maxWidth={maxWidth}
      onWidthChange={setWidth}
      info={Math.min(width, maxWidth) + ' px'}
      actions={
        <Menu
          label={options}
          trigger={
            <IconButton size="sm" aria-label={options}>
              <DotsThreeIcon />
            </IconButton>
          }
        >
          <MenuCheckboxItem
            label={zh ? '显示底部操作' : 'Show footer'}
            checked={footer}
            onCheckedChange={setFooter}
          />
          <MenuCheckboxItem
            label={zh ? '长文件名' : 'Long file name'}
            checked={long}
            onCheckedChange={setLong}
          />
          <MenuSeparator />
          <MenuItem
            label={zh ? '恢复默认宽度' : 'Reset width'}
            onClick={() => setWidth(inspectorWidths.initial)}
          />
        </Menu>
      }
      footer={
        footer && (
          <>
            <Button variant="ghost" onClick={() => setFooter(false)}>
              {zh ? '取消' : 'Cancel'}
            </Button>
            <Button
              variant="primary"
              onClick={() =>
                toast.show({ id: 'apply', message: zh ? '演示设置已应用' : 'Demo settings applied' })
              }
            >
              {zh ? '应用' : 'Apply'}
            </Button>
          </>
        )
      }
    >
      <Properties zh={zh} long={long} />
    </Inspector>
  )
}
