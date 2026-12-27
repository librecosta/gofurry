import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { ContextMenu } from '../../../ui/floating/Menu'
import { useFolderDrag } from '../Drag'
import { commands, FolderMenu, link, NameEditor, type FolderProps } from './FolderActions'
import type { Folder } from './folders'
import styles from './Folders.module.scss'

function FolderCard(props: FolderProps & { folder: Folder }) {
  const { folder } = props
  const drag = useFolderDrag(folder)
  const menu = commands(props, 'cards', folder)
  return (
    <>
      <ContextMenu
        {...menu}
        trigger={
          <a {...link(props, folder.id)} {...drag} title={folder.name}>
            <FolderIcon aria-hidden="true" />
            <bdi>{folder.name}</bdi>
          </a>
        }
      />
      <FolderMenu {...menu} disabled={props.gallery.saving} />
    </>
  )
}

export function FolderList(props: FolderProps) {
  const { current, tree, action } = props.gallery
  const children = current ? tree.children.get(current) : undefined
  const editing = action && 'place' in action && action.place === 'cards' ? action : undefined
  if (!editing && !children?.length) return null
  return (
    <ul className={styles.folders} data-folders="">
      {editing?.kind === 'create' && (
        <li>
          <NameEditor {...props} />
        </li>
      )}
      {children?.map(folder => (
        <li key={folder.id} data-directory={folder.id}>
          {editing?.kind === 'rename' && editing.folder.id === folder.id ? (
            <NameEditor {...props} />
          ) : (
            <FolderCard {...props} folder={folder} />
          )}
        </li>
      ))}
    </ul>
  )
}
