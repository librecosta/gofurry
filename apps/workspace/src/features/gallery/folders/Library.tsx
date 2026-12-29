import { CollectionNav } from '../../collections/Collections'
import { useContext, useMemo, useRef } from 'react'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import { FolderOpenIcon } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { FolderPlusIcon } from '@phosphor-icons/react/dist/csr/FolderPlus'
import { ImagesSquareIcon } from '@phosphor-icons/react/dist/csr/ImagesSquare'
import { SortAscendingIcon } from '@phosphor-icons/react/dist/csr/SortAscending'
import { Menu, MenuRadioGroup, MenuRadioItem } from '../../../ui/floating/Menu'
import { ToolIcon } from '../../../ui/actions/ToolIcon'
import { InlineNotice } from '../../../ui/feedback/InlineNotice'
import { folderSorts as sorts } from '../../../i18n/galleryPreferences'
import type { FolderSort } from './order'
import { IconButton } from '../../../ui/actions/Actions'
import { Tooltip } from '../../../ui/floating/Tooltip'
import { NavGroup, NavItem, NavSectionHeader } from '../../../ui/navigation/SidebarNavigation'
import { Tree, type TreeHandle, type TreeNode } from '../../../ui/navigation/Tree'
import { DragContext } from '../Drag'
import { GalleryRail } from '../GalleryRail'
import { commands, link, messageFor, NameEditor, type FolderProps } from './FolderActions'
import { path, root } from './folders'
import { galleryText } from './gallery-text'
import styles from './Folders.module.scss'

export function Library(props: FolderProps & { compact: boolean; expand?: () => void }) {
  const { gallery, locale, compact, expand, close } = props
  const { action, current, tree } = gallery
  const text = galleryText[locale]
  const { start } = useContext(DragContext)
  const place = close ? 'drawer' : 'tree'
  const draft = action && 'place' in action && action.place === place ? action : undefined
  const treeRef = useRef<TreeHandle>(null)
  const editor = draft && (
    <NameEditor
      {...props}
      restoreFocus={() =>
        treeRef.current?.focus(draft.kind === 'rename' ? draft.folder.id : (draft.parent ?? root))
      }
    />
  )
  const items = useMemo(() => {
    const number = new Intl.NumberFormat(locale)
    function branch(id: string, label: string): TreeNode {
      const count = gallery.usage?.direct.get(id)?.total_count
      return {
        id,
        label,
        count: count ? number.format(count) : undefined,
        icon: FolderIcon,
        openIcon: FolderOpenIcon,
        href: path(id),
        children: tree.children.get(id)?.map(row => branch(row.id, row.name)),
      }
    }
    return [branch(root, text.root)]
  }, [tree, text, gallery.usage, locale])
  const all = link(props, null)
  if (compact) return <GalleryRail locale={locale} inFolder={current !== null} all={all} expand={expand} />
  return (
    <NavGroup>
      <NavItem
        {...all}
        label={text.all}
        count={gallery.usage?.total.total_count.toLocaleString(locale)}
        icon={ImagesSquareIcon}
        current={current === null && location.pathname.includes('/gallery/')}
      />
      <CollectionNav locale={locale} />
      <NavSectionHeader
        title={text.folders}
        action={
          <>
            <Menu
              label={text.sort}
              align="end"
              trigger={
                <ToolIcon
                  size="xs"
                  aria-label={text.sort + ' · ' + text[gallery.sort]}
                  disabled={gallery.saving}
                >
                  <SortAscendingIcon />
                </ToolIcon>
              }
            >
              <MenuRadioGroup
                value={gallery.sort}
                onValueChange={value => gallery.changeSort(value as FolderSort)}
              >
                {sorts.map(key => (
                  <MenuRadioItem key={key} value={key} label={text[key]} />
                ))}
              </MenuRadioGroup>
              {gallery.sort !== 'custom' && <p className={styles.sortHint}>{text.sortHint}</p>}
            </Menu>
            <Tooltip label={text.create}>
              <IconButton
                size="xs"
                aria-label={text.create}
                disabled={!gallery.loaded || gallery.saving}
                onClick={() => gallery.open({ kind: 'create', parent: gallery.folder?.id ?? null, place })}
              >
                <FolderPlusIcon />
              </IconButton>
            </Tooltip>
          </>
        }
      />
      {close && !action && gallery.error && (
        <InlineNotice tone="error" live="assertive">
          {messageFor(gallery.error, locale)}
        </InlineNotice>
      )}
      {gallery.loaded && (
        <Tree
          ref={treeRef}
          embedded
          className={styles.navigation}
          label={text.folders}
          items={items}
          current={current ?? undefined}
          expanded={gallery.expanded}
          onExpandedChange={gallery.setExpanded}
          onActivate={id => {
            gallery.navigate(id)
            close?.()
          }}
          inlineChild={
            draft?.kind === 'create' ? { parent: draft.parent ?? root, content: editor } : undefined
          }
          inlineEdit={draft?.kind === 'rename' ? { id: draft.folder.id, content: editor } : undefined}
          onRename={id => {
            const folder = tree.byId.get(id)
            if (folder) gallery.open({ kind: 'rename', place, folder })
          }}
          onItemPointerDown={(event, id) => {
            const folder = tree.byId.get(id)
            if (folder) start(event, { folder })
          }}
          actions={({ id }) => commands(props, place, tree.byId.get(id))}
        />
      )}
    </NavGroup>
  )
}
