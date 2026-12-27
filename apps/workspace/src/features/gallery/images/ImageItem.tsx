import { useContext, useState, type MouseEvent, type PointerEvent, type CSSProperties } from 'react'
import { DragContext } from '../Drag'
import { Checkbox } from '../../../ui/choices/Choices'
import { ListItem } from '../../../ui/display/List'
import { ContextMenu, MenuItem, MenuSeparator } from '../../../ui/floating/Menu'
import { galleryText } from '../folders/gallery-text'
import { bytes } from '../uploads/bytes'
import { organizeText } from '../organize/organize-text'
import type { Operations } from '../organize/Operations'
import type { Picture, CollectionProps } from './images'
import { imageText } from './image-text'
import { SignedImage } from './signed-image'
import styles from './Images.module.scss'

export function ImageCommands({
  ops,
  image,
  locale,
}: Pick<CollectionProps, 'locale'> & { image: Picture; ops: Operations }) {
  const t = galleryText[locale],
    i = imageText[locale]
  return (
    <>
      <MenuItem label={organizeText[locale].edit} onClick={() => ops.command('edit', image)} />
      <MenuItem label={i.editTags} onClick={() => ops.command('editTags', image)} />
      <MenuItem label={t.move} onClick={() => ops.command('move', image)} />
      <MenuSeparator />
      <MenuItem label={t.delete} tone="danger" onClick={() => ops.command('delete', image)} />
    </>
  )
}

type Props = CollectionProps & {
  image: Picture
  ops: Operations
  slot?: CSSProperties
  docked: boolean
  inspect: (image: Picture) => void
}
export function ImageItem({ collection, locale, image, ops, slot, docked, inspect }: Props) {
  const { id, original_filename: name } = image
  const { selection, select, activate } = collection
  const { start } = useContext(DragContext)
  const [failed, fail] = useState(false),
    [retry, renew] = useState(0)
  const selected = selection.picked.has(id)
  const text = imageText[locale]
  const show = () => select(id)
  const menu = {
    label: text.actions + ' · ' + name,
    children: (
      <>
        <MenuItem label={text.viewImage} onClick={show} />
        <MenuItem label={text.showDetails} onClick={() => inspect(image)} />
        <MenuItem label={text.download} disabled={ops.downloading} onClick={() => void ops.download(image)} />
        {failed && <MenuItem label={galleryText[locale].retry} onClick={() => renew(n => n + 1)} />}
        <MenuSeparator />
        <ImageCommands image={image} ops={ops} locale={locale} />
      </>
    ),
  }
  const mark = (
    <Checkbox
      aria-label={organizeText[locale].select + ' ' + name}
      className={slot ? styles.pick : undefined}
      checked={selected}
      onCheckedChange={(_, event) =>
        selection.click(
          { ctrlKey: true, metaKey: false, shiftKey: 'shiftKey' in event.event && !!event.event.shiftKey },
          id,
          show,
        )
      }
    />
  )
  const picture = (
    <SignedImage
      collection={collection}
      image={image}
      locale={locale}
      use="thumbnail"
      decorative
      retry={retry}
      onFailure={fail}
    />
  )
  const click = (e: MouseEvent) =>
    selection.click(e, id, key => {
      activate(key)
      if (!docked) show()
    })
  const props = {
    'data-photo': id,
    'aria-current': (!selection.active && collection.active?.id === id) || undefined,
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => start(event, { collection, image }),
    onDragStart: (e: React.DragEvent) => e.preventDefault(),
    onDoubleClick: () => {
      if (docked && !selection.active) show()
    },
    onKeyDown: (event: React.KeyboardEvent) => {
      if (
        event.key === 'Enter' &&
        docked &&
        !selection.active &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        event.preventDefault()
        show()
      }
    },
  }
  const pressed = selection.active ? selected : undefined
  if (!slot)
    return (
      <ListItem
        title={name}
        description={new Date(image.created_at).toLocaleString(locale)}
        metadata={bytes(image.bytes, locale)}
        selected={selected}
        selection={mark}
        leading={<span className={styles.thumb}>{picture}</span>}
        buttonProps={props}
        onClick={click}
        aria-pressed={pressed}
        menu={menu}
      />
    )
  return (
    <div className={styles.tile} style={slot} data-selected={selected || undefined}>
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
      {mark}
    </div>
  )
}
