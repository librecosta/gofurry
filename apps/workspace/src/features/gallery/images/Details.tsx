import { PhotoTools } from '../../collections/Collections'
import { Photography } from './Photography'
import { motionFormat } from './Motion'
import { Menu, MenuItem } from '../../../ui/floating/Menu'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { retention } from '../protection'
import { ShieldIcon } from '@phosphor-icons/react/dist/csr/Shield'
import { useLayoutEffect, useRef, useState } from 'react'
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { Button } from '../../../ui/actions/Actions'
import { ToolIcon } from '../../../ui/actions/ToolIcon'
import { Inspector } from '../../../ui/components/Inspector'
import { DataList, DataRow } from '../../../ui/display/DataRow'
import { ListSection } from '../../../ui/display/ListSection'
import { TagGroup } from '../../../ui/display/Tag'
import { Drawer } from '../../../ui/floating/Drawer'
import { InlineNotice } from '../../../ui/feedback/InlineNotice'
import { safeSource, useOperations } from '../organize/Operations'
import { organizeText } from '../organize/organize-text'
import { galleryText } from '../folders/gallery-text'
import { bytes } from '../uploads/bytes'
import { imageText } from './image-text'
import { SignedImage } from './signed-image'
import type { Display } from './useDisplay'
import type { Picture, CollectionProps } from './images'
import styles from './Images.module.scss'

export function Details({
  image,
  selection,
  edit,
  ops,
  preview,
  ...props
}: CollectionProps & {
  image?: Picture
  selection?: Picture[]
  ops: ReturnType<typeof useOperations>
  edit: () => void
  preview?: () => void
}) {
  const { collection, locale } = props
  const [notice, setNotice] = useState<boolean>()
  const labels = galleryText[locale],
    text = organizeText[locale],
    i = imageText[locale]
  const rows = selection ?? (image ? [image] : [])
  if (!rows.length) return <p className={styles.prompt}>{i.noActive}</p>
  const source = image?.source_url
  const folder = (id: string | null) =>
    id
      ? collection.gallery.tree
          .ancestors(id)
          .map(item => item.name)
          .join(' / ') || labels.folder_not_found
      : labels.root
  const tags = collection.library.tags
    .filter(tag => rows.every(row => row.tag_ids?.includes(tag.id)))
    .map(tag => ({ id: tag.id, label: tag.name }))
  function copy(label: string, value: string) {
    return (
      <ToolIcon
        size="xs"
        aria-label={label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setNotice(true)
          } catch {
            setNotice(false)
          }
        }}
      >
        <CopyIcon />
      </ToolIcon>
    )
  }
  return (
    <div className={styles.details}>
      {image && preview && (
        <button className={styles.preview} aria-label={i.viewImage} onClick={preview}>
          <SignedImage {...props} key={image.id} image={image} use="thumbnail" decorative eager />
        </button>
      )}
      <ListSection
        title={image ? i.properties : text.count(rows.length)}
        action={
          image && (
            <>
              <Button size="sm" variant="ghost" icon={<PencilSimpleIcon />} onClick={edit}>
                {text.edit}
              </Button>
              <Menu
                align="end"
                label={i.actions}
                trigger={
                  <ToolIcon aria-label={i.actions + ' · ' + i.properties}>
                    <DotsThreeIcon />
                  </ToolIcon>
                }
              >
                <PhotoTools ids={[image.id]} member={image.member} />
                <MenuItem
                  label={locale === 'zh' ? '替换原图' : 'Replace original'}
                  onClick={() => ops.command('replace', image)}
                />
                <MenuItem
                  label={locale === 'zh' ? '清理元数据' : 'Clean metadata'}
                  onClick={() => ops.command('clean', image)}
                />
              </Menu>
            </>
          )
        }
      >
        {notice !== undefined && (
          <InlineNotice
            tone={notice ? 'success' : 'error'}
            live="polite"
            close={{ label: text.close, onClick: () => setNotice(undefined) }}
          >
            {notice ? i.copied : i.copyFailed}
          </InlineNotice>
        )}
        <DataList stackOnNarrow={false}>
          {image && (
            <>
              <DataRow
                label={locale === 'zh' ? '文件名' : 'Filename'}
                layout="stacked"
                action={copy(i.copyName, image.original_filename)}
              >
                {image.original_filename}
              </DataRow>
              <DataRow label={locale === 'zh' ? '保留状态' : 'Protection'} align="end">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<ShieldIcon weight={image.protected ? 'fill' : 'regular'} />}
                  onClick={() => void collection.protect(!image.protected, [image])}
                >
                  {image.protected ? retention[locale].remove : retention[locale].label}
                </Button>
              </DataRow>
              <DataRow label={i.resolution}>
                {image.width} × {image.height}
              </DataRow>
            </>
          )}
          <DataRow label={i.format}>
            {[
              ...new Set(
                rows.map(r => (r.animation ? motionFormat(r, locale) : r.mime.slice(6).toUpperCase())),
              ),
            ].join(' · ')}
          </DataRow>
          <DataRow label={i.size}>
            {bytes(
              rows.reduce((n, r) => n + r.bytes, 0),
              locale,
            )}
          </DataRow>
          {image?.animation && (
            <>
              <DataRow label={locale === 'zh' ? '帧数' : 'Frames'}>{image.animation.frames}</DataRow>
              <DataRow label={locale === 'zh' ? '单次时长' : 'Duration per play'}>
                {image.animation.duration_ms / 1000} s
              </DataRow>
              <DataRow label={locale === 'zh' ? '播放次数' : 'Plays'}>
                {image.animation.loops || (locale === 'zh' ? '无限循环' : 'Infinite')}
              </DataRow>
            </>
          )}
          {image?.taken_at && (
            <DataRow label={locale === 'zh' ? '拍摄时间' : 'Captured'}>
              {image.camera_local
                ? image.taken_at.slice(0, 19).replace('T', ' ') +
                  (locale === 'zh' ? '（相机时间）' : ' (camera time)')
                : new Date(image.taken_at).toLocaleString(locale)}
            </DataRow>
          )}
          {image && (
            <DataRow label={locale === 'zh' ? '更新时间' : 'Updated'}>
              {new Date(image.updated_at).toLocaleString(locale)}
            </DataRow>
          )}
          {image && <DataRow label={i.created}>{new Date(image.created_at).toLocaleString(locale)}</DataRow>}
          <DataRow label={image ? i.folder : i.locations} layout="stacked">
            {[...new Set(rows.map(r => folder(r.folder_id)))].join(' · ')}
          </DataRow>
          {image?.author_name && <DataRow label={text.author}>{image.author_name}</DataRow>}
          {source && safeSource(source) && (
            <DataRow label={i.source} layout="stacked" action={copy(i.copySource, source)}>
              <a href={source} rel="noreferrer noopener" target="_blank">
                {source}
              </a>
            </DataRow>
          )}
          {!!tags.length && (
            <DataRow label={image ? text.tags : i.common} layout="stacked">
              <TagGroup items={tags} maxVisible={6} locale={locale} />
            </DataRow>
          )}
        </DataList>
      </ListSection>
      {image && collection.gallery.tag && (
        <Photography key={image.content_id} image={image} tag={collection.gallery.tag} locale={locale} />
      )}
    </div>
  )
}
function PanelBody({
  image,
  selection,
  preview,
  ...props
}: CollectionProps & { image?: Picture; selection?: Picture[]; preview: () => void }) {
  const ops = useOperations(props)
  return (
    <>
      <Details
        {...props}
        image={image}
        selection={selection}
        preview={preview}
        ops={ops}
        edit={() => ops.command('edit', image)}
      />
      {ops.dialogs}
    </>
  )
}
export function Properties({
  display: d,
  target,
  clear,
  ...props
}: CollectionProps & { display: Display; target?: Picture; clear: () => void }) {
  const body = useRef<HTMLDivElement>(null)
  const { locale, collection } = props
  const { selection, active } = collection
  const image = target ?? (selection.active ? undefined : active)
  const key = image?.id ?? (selection.active ? 'selection' : 'none')
  useLayoutEffect(() => {
    body.current?.scrollTo(0, 0)
  }, [key])
  const title = imageText[locale].panel
  const close = () => (target ? clear() : d.toggle(false))
  const content = (
    <PanelBody
      {...props}
      key={key}
      image={image}
      selection={!target && selection.active ? selection.rows : undefined}
      preview={() => {
        if (d.drawer || target) close()
        collection.select(image!.id)
      }}
    />
  )
  if (target || d.drawer)
    return (
      <Drawer
        title={title}
        open
        onOpenChange={next => {
          if (!next) close()
        }}
        closeLabel={organizeText[locale].close}
        width={320}
        finalFocus={target ? undefined : d.trigger}
      >
        {content}
      </Drawer>
    )
  return (
    <Inspector
      id={d.id}
      title={title}
      open={d.docked}
      onOpenChange={d.toggle}
      locale={locale}
      triggerRef={d.trigger}
      width={d.preferred}
      maxWidth={d.max}
      onWidthChange={d.setWidth}
      bodyRef={body}
    >
      {content}
    </Inspector>
  )
}
