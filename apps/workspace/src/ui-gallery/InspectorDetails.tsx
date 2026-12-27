import { useEffect, useState, useRef } from 'react'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { bytes } from '../features/gallery/uploads/bytes'
import { Button } from '../ui/actions/Actions'
import { Avatar } from '../ui/display/Avatar'
import { AvatarGroup } from '../ui/display/AvatarGroup'
import { Badge, StatusDot } from '../ui/display/Badge'
import { DataList, DataRow } from '../ui/display/DataRow'
import { ListSection } from '../ui/display/ListSection'
import { TagGroup } from '../ui/display/Tag'
import { Skeleton } from '../ui/feedback/Loading'
import { EmptyState, ErrorState } from '../ui/feedback/States'
import { useToast } from '../ui/feedback/Toast'
import { CopyValue } from './CopyValue'
import { summarize, type Folder, type Photo, type Resource } from './previews/inspectorResources'
import styles from './InspectorSample.module.scss'

export const scenarios = [
  ['ready', '即时显示', 'Immediate'],
  ['preview-delay', '预览图延迟', 'Delayed preview'],
  ['details-delay', '属性延迟', 'Delayed properties'],
  ['preview-error', '预览图失败', 'Preview unavailable'],
  ['source-error', '来源信息失败', 'Source unavailable'],
  ['details-error', '详情读取失败', 'Details unavailable'],
] as const
export type Scenario = (typeof scenarios)[number][0]

// Keep the simulated read above both hosts. Only the latest object and scenario can publish.
export function useDetailRead(id: string | undefined, scenario: Scenario, visible: boolean) {
  const key = id && scenario !== 'ready' ? id + '/' + scenario : null
  const [completed, setCompleted] = useState<string | null>(null)
  const [retry, setRetry] = useState<string | null>(null)
  const retryButton = useRef<HTMLButtonElement>(null)
  const retrying = !!key && retry === key
  useEffect(() => {
    setCompleted(null)
    setRetry(null)
  }, [key])
  useEffect(() => {
    if (!visible || !key || key === completed || (!retrying && !scenario.endsWith('-delay'))) return
    const timer = window.setTimeout(
      () => {
        const button = retryButton.current
        if (button && document.activeElement === button) {
          button.closest<HTMLElement>('[role=region],[role=dialog]')?.focus({ preventScroll: true })
        }
        setCompleted(key)
      },
      retrying ? 500 : 1600,
    )
    return () => window.clearTimeout(timer)
  }, [key, scenario, visible, retrying, completed])
  return {
    state: !key || completed === key ? ('ready' as const) : scenario,
    retrying: retrying && completed !== key,
    retryButton,
    retry: () => setRetry(key),
  }
}

export type Preview = (photo: Photo, origin: HTMLButtonElement) => void

function Tags({ tags, zh }: { tags: string[]; zh: boolean }) {
  return (
    <TagGroup
      size="sm"
      items={tags.map(label => ({ id: label, label }))}
      maxVisible={5}
      locale={zh ? 'zh' : 'en'}
    />
  )
}

type Read = ReturnType<typeof useDetailRead>
function Picture({ zh, photo, read, show }: { zh: boolean; photo: Photo; read: Read; show: Preview }) {
  const locale = zh ? 'zh' : 'en'
  const contributors = zh ? '贡献者' : 'Contributors'
  const toast = useToast()
  const notify = (message: string) => toast.show({ id: 'copy', message })
  const retry = (
    <Button ref={read.retryButton} size="sm" loading={read.retrying} onClick={read.retry}>
      {zh ? '重试' : 'Retry'}
    </Button>
  )
  const { name, width, height, src, format, location, url, author, description } = photo
  if (read.state === 'details-error')
    return (
      <div className={styles.message}>
        <ErrorState
          title={zh ? '无法读取图片信息' : 'Could not load image details'}
          description={zh ? '请稍后重试。' : 'Please try again.'}
          actions={retry}
        />
      </div>
    )
  const pending = read.state === 'details-delay'
  return (
    <>
      <div
        className={styles.media}
        style={{ aspectRatio: width + '/' + height }}
        aria-busy={read.state === 'preview-delay'}
      >
        {read.state === 'preview-error' ? (
          <ErrorState title={zh ? '无法加载预览图' : 'Preview unavailable'} actions={retry} />
        ) : read.state === 'preview-delay' ? (
          <Skeleton shape="block" radius="sm" />
        ) : (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label={(zh ? '查看大图 · ' : 'Preview · ') + name}
            className={styles.preview}
            onClick={event => show(photo, event.currentTarget)}
          >
            <img src={src} alt="" width={width} height={height} draggable={false} />
          </button>
        )}
      </div>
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
            <Badge size="sm">{format === 'webp' ? 'WebP' : format.toUpperCase()}</Badge>
          </DataRow>
          <DataRow label={zh ? '图片尺寸' : 'Dimensions'}>
            {width} × {height}
          </DataRow>
          {photo.bytes !== undefined && (
            <DataRow label={zh ? '文件大小' : 'File size'}>{bytes(photo.bytes, locale)}</DataRow>
          )}
          <DataRow label={zh ? '添加时间' : 'Added'}>
            <time dateTime={photo.added.replace(' ', 'T')}>{photo.added}</time>
          </DataRow>
          <DataRow label={zh ? '存储位置' : 'Location'}>
            {zh ? '私人图库' : 'Private gallery'} / {location}
          </DataRow>
        </DataList>
      </ListSection>
      <ListSection title={zh ? '来源信息' : 'Source information'}>
        {pending ? (
          <div aria-busy="true" className={styles.pending}>
            <Skeleton width="58%" />
            <Skeleton width="74%" />
            <Skeleton width="95%" />
            <Skeleton width="70%" />
          </div>
        ) : read.state === 'source-error' ? (
          <div className={styles.issue}>
            {zh ? '暂时无法获取来源。' : 'Source unavailable.'}
            {retry}
          </div>
        ) : (
          <DataList className={styles.properties} stackOnNarrow={false}>
            <DataRow label={zh ? '来源' : 'Source'}>
              {photo.source === 'USFWS' ? 'USFWS' : zh ? '私人上传' : 'Private upload'}
            </DataRow>
            <DataRow label={zh ? '作者' : 'Author'}>
              {photo.source === 'USFWS' ? (
                'Peter Pearsall'
              ) : (
                <span className={styles.author}>
                  <Avatar size="sm" avatar={author.avatar} />
                  {author.name}
                </span>
              )}
            </DataRow>
            {photo.contributors.length > 0 && (
              <DataRow label={contributors}>
                <AvatarGroup
                  label={contributors}
                  locale={locale}
                  members={photo.contributors}
                  maxVisible={4}
                  size="sm"
                />
              </DataRow>
            )}
            {url && (
              <DataRow
                layout="stacked"
                label={zh ? '来源链接' : 'Source URL'}
                action={
                  <CopyValue
                    value={url}
                    zh={zh}
                    label={zh ? '复制来源链接' : 'Copy source URL'}
                    onAction={notify}
                  />
                }
              >
                {url}
              </DataRow>
            )}
          </DataList>
        )}
      </ListSection>
      {!pending && (
        <>
          <ListSection title={zh ? '标签' : 'Tags'}>
            <Tags tags={photo.tags} zh={zh} />
          </ListSection>
          <ListSection title={zh ? '描述' : 'Description'}>{description[locale]}</ListSection>
        </>
      )}
    </>
  )
}

function FolderInfo({ zh, folder }: { zh: boolean; folder: Folder }) {
  return (
    <>
      <div className={styles.folderTitle}>
        <FolderIcon weight="regular" size={32} aria-hidden="true" />
        <strong>{folder.name}</strong>
      </div>
      <ListSection title={zh ? '基本信息' : 'Basic information'}>
        <DataList className={styles.properties} stackOnNarrow={false}>
          <DataRow label={zh ? '所在位置' : 'Location'}>
            {zh ? '私人图库' : 'Private gallery'} / {folder.location}
          </DataRow>
          <DataRow label={zh ? '创建时间' : 'Created'}>{folder.created}</DataRow>
          <DataRow label={zh ? '更新时间' : 'Updated'}>{folder.updated}</DataRow>
        </DataList>
      </ListSection>
      <ListSection title={zh ? '直接包含的内容' : 'Direct contents'}>
        <DataList className={styles.properties} stackOnNarrow={false}>
          <DataRow label={zh ? '子文件夹' : 'Subfolders'}>{folder.childCount}</DataRow>
          {folder.imageCount !== undefined && (
            <DataRow label={zh ? '图片' : 'Images'}>{folder.imageCount}</DataRow>
          )}
          {folder.bytes !== undefined && (
            <DataRow label={zh ? '图片大小' : 'Image size'}>{bytes(folder.bytes, zh ? 'zh' : 'en')}</DataRow>
          )}
        </DataList>
      </ListSection>
    </>
  )
}

function Summary({ zh, items }: { zh: boolean; items: Resource[] }) {
  const summary = summarize(items)
  const partial = summary.known < summary.pictures
  return (
    <>
      <ListSection title={zh ? '所选项目' : 'Selection'}>
        <DataList className={styles.properties} stackOnNarrow={false}>
          <DataRow label={zh ? '图片' : 'Images'}>{summary.pictures}</DataRow>
          <DataRow label={zh ? '文件夹' : 'Folders'}>{summary.folders}</DataRow>
          <DataRow label={zh ? '所在位置' : 'Location'}>
            {summary.location ?? (zh ? '多个位置' : 'Multiple locations')}
          </DataRow>
        </DataList>
      </ListSection>
      {summary.pictures > 0 && (
        <ListSection title={zh ? '所选图片' : 'Selected images'}>
          <DataList className={styles.properties} stackOnNarrow={false}>
            {summary.known > 0 && (
              <DataRow label={partial ? (zh ? '已知大小' : 'Known size') : zh ? '总大小' : 'Total size'}>
                {bytes(summary.total, zh ? 'zh' : 'en')}
                {partial &&
                  (zh
                    ? '（' + summary.known + ' 张）'
                    : ' (' + summary.known + ' of ' + summary.pictures + ')')}
              </DataRow>
            )}
            <DataRow label={zh ? '图片格式' : 'Formats'}>
              {summary.formats
                .map(format => (format === 'webp' ? 'WebP' : format.toUpperCase()))
                .join(zh ? '、' : ', ')}
            </DataRow>
            <DataRow layout="stacked" label={zh ? '共同标签' : 'Shared tags'}>
              {summary.tags.length ? (
                <Tags zh={zh} tags={summary.tags} />
              ) : zh ? (
                '没有共同标签'
              ) : (
                'No shared tags'
              )}
            </DataRow>
          </DataList>
        </ListSection>
      )}
    </>
  )
}

export function InspectorDetails({
  items,
  zh,
  read,
  show,
}: {
  items: Resource[]
  zh: boolean
  read: Read
  show: Preview
}) {
  if (!items.length)
    return (
      <div className={styles.message}>
        <EmptyState
          variant="compact"
          icon={<InfoIcon weight="regular" />}
          title={zh ? '未选择项目' : 'Nothing selected'}
          description={
            zh ? '选择图片或文件夹以查看详细信息。' : 'Choose an image or folder to view its details.'
          }
        />
      </div>
    )
  if (items.length > 1) return <Summary items={items} zh={zh} />
  const item = items[0]
  return item.kind === 'folder' ? (
    <FolderInfo folder={item} zh={zh} />
  ) : (
    <Picture key={item.id} zh={zh} photo={item} read={read} show={show} />
  )
}
