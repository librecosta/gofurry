import { PhotoTools } from '../../collections/Collections'
import { albumID } from '../../../app/routes/paths'
import { Motion, motionFormat } from './Motion'
import { LinkIcon } from '@phosphor-icons/react/dist/csr/Link'
import { ShieldIcon } from '@phosphor-icons/react/dist/csr/Shield'
import { retention } from '../protection'
import { memo, useState, type MouseEvent, type PointerEvent, type RefObject, type ContextType } from 'react'
import type { DragContext } from '../Drag'
import { Checkbox } from '../../../ui/choices/Choices'
import { ListItem } from '../../../ui/display/List'
import { ContextMenu, MenuItem, MenuSeparator } from '../../../ui/floating/Menu'
import { galleryText } from '../folders/gallery-text'
import { bytes } from '../uploads/bytes'
import { organizeText } from '../organize/organize-text'
import type { Operations } from '../organize/Operations'
import type { Picture, CollectionProps } from './images'
import { imageText } from './image-text'
import { SignedImage, type ImageReader } from './signed-image'
import styles from './Images.module.scss'

export function ImageCommands({
  ops,
  image,
  locale,
}: Pick<CollectionProps, 'locale'> & { image: Picture; ops: Pick<Operations, 'command' | 'protect'> }) {
  const t = galleryText[locale],
    i = imageText[locale]
  return (
    <>
      <MenuItem label={organizeText[locale].edit} onClick={() => ops.command('edit', image)} />
      <PhotoTools ids={[image.id]} member={image.member} position={image.position} />
      <MenuItem label={i.editTags} onClick={() => ops.command('editTags', image)} />
      <MenuItem
        icon={<ShieldIcon />}
        label={image.protected ? retention[locale].remove : retention[locale].label}
        onClick={() => ops.protect(image)}
      />
      <MenuItem
        label={locale === 'zh' ? '替换原图' : 'Replace original'}
        onClick={() => ops.command('replace', image)}
      />
      <MenuItem
        label={locale === 'zh' ? '清理元数据' : 'Clean metadata'}
        onClick={() => ops.command('clean', image)}
      />
      <MenuItem label={t.move} onClick={() => ops.command('move', image)} />
      <MenuSeparator />
      <MenuItem
        label={albumID() ? (locale === 'zh' ? '删除原图' : 'Delete original') : t.delete}
        tone="danger"
        onClick={() => ops.command('delete', image)}
      />
    </>
  )
}

export type ImageActions = {
  docked: boolean
  collection: CollectionProps['collection']
  ops: Operations
  inspect: (image: Picture) => void
  start: ContextType<typeof DragContext>['start']
}
type Props = {
  locale: CollectionProps['locale']
  image: Picture
  reader: ImageReader
  actions: RefObject<ImageActions>
  grid: boolean
  current: boolean
  selected: boolean
  selecting: boolean
  downloading: boolean
}
// Geometry belongs to the outer tile. Appending a batch or resizing the
// inspector must not rebuild every checkbox, trigger and menu.
export const ImageItem = memo(function ImageItem({
  reader,
  actions,
  locale,
  image,
  grid,
  current,
  selected,
  selecting,
  downloading,
}: Props) {
  const { id, original_filename: name } = image
  const [failed, fail] = useState(false),
    [retry, renew] = useState(0)
  const [playing, play] = useState(false)
  const motion = image.animation && (
    <Motion image={image} locale={locale} grid={grid} active={playing} change={play} disabled={selecting} />
  )
  const text = imageText[locale]
  const show = () => actions.current.collection.select(id)
  const ops: Pick<Operations, 'command' | 'protect'> = {
    protect: image => actions.current.ops.protect(image),
    command: (...args) => actions.current.ops.command(...args),
  }
  const menu = {
    label: text.actions + ' · ' + name,
    children: (
      <>
        <MenuItem label={text.viewImage} onClick={show} />
        <MenuItem label={text.showDetails} onClick={() => actions.current.inspect(image)} />
        <MenuItem
          label={text.download}
          disabled={downloading}
          onClick={() => void actions.current.ops.download(image)}
        />
        {failed && <MenuItem label={galleryText[locale].retry} onClick={() => renew(n => n + 1)} />}
        <MenuSeparator />
        <ImageCommands image={image} ops={ops} locale={locale} />
      </>
    ),
  }
  const mark = (
    <Checkbox
      aria-label={organizeText[locale].select + ' ' + name}
      className={grid ? styles.pick : undefined}
      checked={selected}
      onCheckedChange={(_, event) =>
        actions.current.collection.selection.click(
          { ctrlKey: true, metaKey: false, shiftKey: 'shiftKey' in event.event && !!event.event.shiftKey },
          id,
          show,
        )
      }
    />
  )
  const protectedLabel = locale === 'zh' ? '优先保留' : 'Protected'
  const sharedLabel = locale === 'zh' ? '已关联有效分享' : 'In an active share'
  const picture = (
    <SignedImage
      collection={reader}
      image={image}
      locale={locale}
      key={image.content_id + String(playing)}
      use={playing && !selecting ? 'original' : 'thumbnail'}
      decorative
      retry={retry}
      onFailure={fail}
    />
  )
  const click = (e: MouseEvent) =>
    actions.current.collection.selection.click(e, id, key => {
      actions.current.collection.activate(key)
      if (!actions.current.docked) show()
    })
  const props = {
    'data-photo': id,
    'aria-current': (!selecting && current) || undefined,
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) =>
      actions.current.start(event, { collection: actions.current.collection, image }),
    onDragStart: (e: React.DragEvent) => e.preventDefault(),
    onDoubleClick: () => {
      if (actions.current.docked && !selecting) show()
    },
    onKeyDown: (event: React.KeyboardEvent) => {
      if (
        event.key === 'Enter' &&
        actions.current.docked &&
        !selecting &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        event.preventDefault()
        show()
      }
    },
  }
  const pressed = selecting ? selected : undefined
  if (!grid)
    return (
      <ListItem
        title={name}
        description={
          (image.protected ? protectedLabel + ' · ' : '') +
          (image.shared ? sharedLabel + ' · ' : '') +
          (image.member ? (locale === 'zh' ? '已加入 · ' : 'In album · ') : '') +
          (image.animation ? motionFormat(image, locale) + ' · ' : '') +
          new Date(image.created_at).toLocaleString(locale)
        }
        metadata={bytes(image.bytes, locale)}
        selected={selected}
        selection={mark}
        leading={
          <span className={styles.thumb}>
            {motion}
            {picture}
          </span>
        }
        buttonProps={props}
        onClick={click}
        aria-pressed={pressed}
        menu={menu}
      />
    )
  return (
    <>
      <ContextMenu
        {...menu}
        trigger={
          <button
            {...props}
            type="button"
            className={styles.resource}
            aria-label={name}
            aria-pressed={pressed}
            onClick={click}
          >
            {picture}
          </button>
        }
      />
      {motion}
      {image.protected && (
        <span className={styles.protected} role="img" title={protectedLabel} aria-label={protectedLabel}>
          <ShieldIcon weight="fill" />
        </span>
      )}
      {image.shared && (
        <span className={styles.shared} role="img" title={sharedLabel} aria-label={sharedLabel}>
          <LinkIcon weight="bold" />
        </span>
      )}
      {image.member && <span className={styles.inAlbum}>{locale === 'zh' ? '已加入' : 'In album'}</span>}
      {mark}
    </>
  )
})
