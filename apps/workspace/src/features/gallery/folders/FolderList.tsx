import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { List, ListItem } from '../../../ui/display/List'
import { ContextMenu } from '../../../ui/floating/Menu'
import { useFolderDrag } from '../Drag'
import { commands, FolderMenu, link, NameEditor, type FolderProps } from './FolderActions'
import type { Folder } from './folders'
import styles from './Folders.module.scss'

function FolderCard(props: FolderProps & { folder: Folder; list?: boolean }) {
  const { folder } = props
  const drag = useFolderDrag(folder)
  const menu = commands(props, 'cards', folder)
  if (props.list) {
    const { href, onClick } = link(props, folder.id)
    const linkProps = { ...drag, onClick, 'data-directory': folder.id }
    return (
      <ListItem
        title={folder.name}
        menu={menu}
        href={href}
        linkProps={linkProps}
        leading={
          <span className={styles.folderIcon}>
            <FolderIcon size={20} />
          </span>
        }
      />
    )
  }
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

export function FolderList(props: FolderProps & { list: boolean }) {
  const { current, tree, action } = props.gallery
  const children = current ? tree.children.get(current) : undefined
  const editing = action && 'place' in action && action.place === 'cards' ? action : undefined
  if (!editing && !children?.length) return null
  if (props.list)
    return (
      <div data-folders="">
        <List size="lg">
          {editing?.kind === 'create' && (
            <li>
              <NameEditor {...props} />
            </li>
          )}
          {children?.map(folder =>
            editing?.kind === 'rename' && editing.folder.id === folder.id ? (
              <li key={folder.id}>
                <NameEditor {...props} />
              </li>
            ) : (
              <FolderCard {...props} key={folder.id} folder={folder} />
            ),
          )}
        </List>
      </div>
    )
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
