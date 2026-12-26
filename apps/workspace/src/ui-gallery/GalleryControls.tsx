import { useState } from 'react'
import { Menu } from '@base-ui/react/menu'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import type { Locale } from '../i18n/preferences'
import { Button } from '../ui/components/Button'
import { TextInput } from '../ui/components/TextInput'
import { Divider } from '../ui/components/Layout'
import { MenuPopup, MenuItem } from '../ui/components/Menu'
import { FolderPicker } from '../features/gallery/folders/FolderPicker'
import { InlineRename } from '../features/gallery/folders/InlineRename'
import { galleryText } from '../features/gallery/folders/gallery-text'
import { indexFolders, root } from '../features/gallery/folders/folders'
import { UploadReviewDialog } from '../features/gallery/uploads/UploadReviewDialog'
import { DragPreview } from '../features/gallery/Drag'
import { Group } from './Foundations'
import styles from './Gallery.module.scss'

type Props = { locale: Locale }
const long = 'Studio · Coastal illustration and character design references 海边与山野'
const source = { id: 'forest', name: 'Forest', parent_id: 'art' }
const tree = indexFolders([
  { id: 'art', name: 'Artwork', parent_id: null },
  source,
  { id: 'dawn', name: '朝焼け', parent_id: source.id },
  { id: 'long', name: long, parent_id: null },
  { id: 'empty', name: 'Inbox', parent_id: null },
])

export function Controls({ locale }: Props) {
  const zh = locale === 'zh'
  const text = galleryText[locale]
  const [selected, select] = useState('move')
  return (
    <>
      <Group title="TextInput · Focus">
        <div className={styles.inputs}>
          <label>
            {zh ? '默认' : 'Default'}
            <TextInput placeholder={text.newName} />
          </label>
          <label>
            {zh ? '长文本' : 'Long text'}
            <TextInput defaultValue={long} />
          </label>
          <label>
            {zh ? '不可用' : 'Disabled'}
            <TextInput disabled defaultValue="Forest" />
          </label>
          <label>
            {zh ? '错误' : 'Error'}
            <TextInput aria-invalid defaultValue="Artwork" />
          </label>
        </div>
      </Group>
      <Group title="Menu · MenuItem · Divider">
        <Menu.Root>
          <Menu.Trigger render={<Button>{text.actions}</Button>} />
          <MenuPopup label={text.actions}>
            <MenuItem aria-current={selected === 'rename' || undefined} onClick={() => select('rename')}>
              <PencilSimpleIcon />
              {text.rename}
            </MenuItem>
            <MenuItem aria-current={selected === 'move' || undefined} onClick={() => select('move')}>
              <FolderIcon />
              {text.move}
            </MenuItem>
            <Divider />
            <MenuItem data-danger onClick={() => select('delete')}>
              <TrashIcon />
              {text.delete}
            </MenuItem>
          </MenuPopup>
        </Menu.Root>
      </Group>
    </>
  )
}

export function FolderSamples({ locale }: Props) {
  const text = galleryText[locale],
    zh = locale === 'zh'
  const [edit, setEdit] = useState<'create' | 'rename' | 'error' | 'saving'>()
  const [target, setTarget] = useState('art')
  const [empty, setEmpty] = useState(false)
  const [name, setName] = useState('Forest')
  return (
    <>
      <Group title="InlineRename">
        <div className={styles.row}>
          <Button onClick={() => setEdit('create')}>{text.create}</Button>
          <Button onClick={() => setEdit('rename')}>{text.rename}</Button>
          <Button onClick={() => setEdit('error')}>{zh ? '重名' : 'Duplicate'}</Button>
          <Button onClick={() => setEdit('saving')}>{zh ? '提交中' : 'Saving'}</Button>
        </div>
        <div className={styles.example}>
          {edit ? (
            <InlineRename
              key={edit}
              locale={locale}
              saving={edit === 'saving'}
              error={edit === 'error' ? text.folder_name_taken : undefined}
              name={edit === 'create' ? undefined : name}
              onCancel={() => setEdit(undefined)}
              onSave={async next => {
                setName(next)
                setEdit(undefined)
              }}
            />
          ) : (
            <span>{name}</span>
          )}
        </div>
      </Group>
      <Group title="FolderPicker">
        <Button
          aria-pressed={empty}
          onClick={() => {
            setEmpty(!empty)
            setTarget('art')
          }}
        >
          {empty ? (zh ? '多级目录' : 'Nested folders') : zh ? '空目录' : 'Empty library'}
        </Button>
        <div className={styles.example}>
          <FolderPicker
            key={String(empty)}
            locale={locale}
            tree={empty ? indexFolders([]) : tree}
            value={empty ? root : target}
            onChange={setTarget}
            allowed={empty ? undefined : tree.destinations(source)}
          />
        </div>
      </Group>
      <Group title="DragPreview · DropTarget">
        <div className={styles.row}>
          <DragPreview kind="image" label="Landscape.png" />
          <DragPreview kind="image" label={zh ? '已选 5 张' : '5 selected'} />
          <DragPreview kind="folder" label="Forest" />
          <DragPreview kind="folder" label="Forest" invalid />
        </div>
        <div className={styles.row}>
          <span data-directory="" data-drop="valid" className={styles.target}>
            <FolderIcon />
            {zh ? '允许移动' : 'Allowed'}
          </span>
          <span data-directory="" data-drop="invalid" className={styles.target}>
            <FolderIcon />
            {zh ? '不能移动' : 'Unavailable'}
          </span>
        </div>
      </Group>
    </>
  )
}

async function sampleImage(index: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 180
  canvas.height = 120
  const c = canvas.getContext('2d')!
  c.fillStyle = ['#f6d49d', '#163950', '#81c5bd'][index]
  c.fillRect(0, 0, 180, 120)
  c.fillStyle = '#fff2c4'
  c.beginPath()
  c.arc(46 + index * 38, 37, 18, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = ['#9b524a', '#42859b', '#30534b'][index]
  for (let i = 0; i < 5; i++) {
    c.beginPath()
    c.moveTo(i * 45 - 60, 120)
    c.lineTo(i * 45, 55 + ((i + index) % 3) * 15)
    c.lineTo(i * 45 + 60, 120)
    c.fill()
  }
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
  return new File([blob!], ['山野.png', 'Night.png', long + '.png'][index], { type: 'image/png' })
}
class Unreadable extends File {
  override stream(): never {
    throw new DOMException('Sample', 'NotReadableError')
  }
}
export function UploadSamples({ locale }: Props) {
  const [review, open] = useState<{ files: File[]; available: number }>()
  const zh = locale === 'zh'
  const labels = zh
    ? ['单张', '多张', '异常文件', '容量不足', '空列表']
    : ['Single', 'Multiple', 'Invalid files', 'Low storage', 'Empty list']
  async function launch(i: number) {
    const files = i === 4 ? [] : await Promise.all((i === 0 ? [0] : [0, 1, 2]).map(sampleImage))
    if (i === 2)
      files.push(
        new File(['text'], 'notes.txt'),
        new File([], 'Empty.jpg'),
        new Unreadable(['xx'], 'Offline.png'),
      )
    open({ files, available: i === 3 ? 128 : 51000000 })
  }
  return (
    <Group title="UploadReviewDialog · UploadFileList">
      <div className={styles.row}>
        {labels.map((label, i) => (
          <Button key={label} onClick={() => launch(i)}>
            {label}
          </Button>
        ))}
      </div>
      {review && (
        <UploadReviewDialog
          locale={locale}
          initialFiles={review.files}
          tree={tree}
          initialFolder="art"
          available={review.available}
          onUpload={() => {}}
          onClose={() => open(undefined)}
        />
      )}
    </Group>
  )
}
