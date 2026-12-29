import { PhotoTools } from '../../collections/Collections'
import { albumID } from '../../../app/routes/paths'
import { ShieldIcon } from '@phosphor-icons/react/dist/csr/Shield'
import { retention } from '../protection'
import { useRef, useLayoutEffect } from 'react'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { FolderSimpleIcon } from '@phosphor-icons/react/dist/csr/FolderSimple'
import { CheckSquareIcon } from '@phosphor-icons/react/dist/csr/CheckSquare'
import { SidebarSimpleIcon } from '@phosphor-icons/react/dist/csr/SidebarSimple'
import { ListIcon } from '@phosphor-icons/react/dist/csr/List'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { SortAscendingIcon } from '@phosphor-icons/react/dist/csr/SortAscending'
import { Button } from '../../../ui/actions/Actions'
import { ToolIcon } from '../../../ui/actions/ToolIcon'
import { ButtonGroup } from '../../../ui/actions/ButtonGroup'
import { ThumbnailSize, sizes, type ThumbSize } from '../../../ui/components/ThumbnailSize'
import { Toolbar, ToolbarGroup } from '../../../ui/components/PageHeader'
import { SelectionBar } from '../../../ui/display/SelectionBar'
import { InlineNotice } from '../../../ui/feedback/InlineNotice'
import { SearchField } from '../../../ui/fields/SearchField'
import {
  Menu,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  Submenu,
} from '../../../ui/floating/Menu'
import { activeFilters, FilterChips, FilterPanel } from './Filters'
import { galleryText } from '../folders/gallery-text'
import { imageText } from '../images/image-text'
import { organizeText } from './organize-text'
import { imageSorts as sorts } from '../../../i18n/galleryPreferences'
import type { CollectionProps } from '../images/images'
import type { Operations } from './Operations'
import type { Display } from '../images/useDisplay'
import styles from './Tools.module.scss'

export function Tools({
  width,
  display: d,
  ops,
  ...props
}: CollectionProps & { width: number; display: Display; ops: Operations }) {
  const { collection, locale } = props
  const { selection, page, term, sort } = collection
  const zh = locale === 'zh'
  const text = organizeText[locale],
    labels = galleryText[locale],
    i = imageText[locale]
  const filter = useRef<HTMLButtonElement>(null),
    enter = useRef<HTMLButtonElement>(null),
    all = useRef<HTMLElement>(null)
  const transfer = useRef(false)
  const count = selection.rows.length
  const blocked = !count || count > 100
  const small = width < 590,
    compact = width < 705
  const items = activeFilters(props)
  useLayoutEffect(() => {
    if (transfer.current) (selection.active ? all : enter).current?.focus({ preventScroll: true })
    transfer.current = false
  }, [selection.active])
  const toggle = () => {
    transfer.current = true
    selection.reset(!selection.active)
  }
  const viewMenu = (
    <Submenu label={i.view}>
      <MenuRadioGroup value={d.view} onValueChange={v => d.change(v === 'list' ? 'list' : 'grid')}>
        <MenuRadioItem label={i.grid} value="grid" />
        <MenuRadioItem label={i.list} value="list" />
      </MenuRadioGroup>
    </Submenu>
  )
  const resizeMenu = d.view === 'grid' && (
    <Submenu label={i.sizeTitle}>
      <MenuRadioGroup value={d.size} onValueChange={v => d.resize(v as ThumbSize)}>
        {sizes(zh).map(s => (
          <MenuRadioItem key={s.value} {...s} />
        ))}
      </MenuRadioGroup>
    </Submenu>
  )
  const move = <MenuItem disabled={blocked} label={labels.move} onClick={() => ops.command('move')} />
  const tagItems = (
    <>
      {(['add_tags', 'remove_tags'] as const).map(kind => (
        <MenuItem key={kind} disabled={blocked} label={text[kind]} onClick={() => ops.command(kind)} />
      ))}
    </>
  )
  return (
    <>
      <Toolbar label={text.toolbar} className={styles.tools}>
        {selection.active ? (
          <div className={styles.batch}>
            <SelectionBar
              aria-label={text.batch}
              selectAllLabel={collection.paged ? (zh ? '选择本页' : 'Select this page') : i.loaded}
              selectAllRef={all}
              selectedCount={count}
              selectableCount={page.images.length}
              locale={locale}
              onSelectAllChange={on => (on ? selection.all() : selection.reset(true))}
              onExit={toggle}
            >
              {!small && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={blocked}
                    icon={<FolderSimpleIcon />}
                    onClick={() => ops.command('move')}
                  >
                    {labels.move}
                  </Button>
                  <Menu
                    label={text.tags}
                    trigger={
                      <Button size="sm" variant="ghost" disabled={blocked} icon={<TagIcon />}>
                        {text.tags}
                      </Button>
                    }
                  >
                    {tagItems}
                  </Menu>
                </>
              )}
              <Menu
                align="end"
                label={text.batch}
                trigger={
                  <ToolIcon size="sm" aria-label={text.batch}>
                    <DotsThreeIcon />
                  </ToolIcon>
                }
              >
                {small && (
                  <>
                    {move}
                    {tagItems}
                  </>
                )}
                {[true, false].map(on => (
                  <MenuItem
                    key={String(on)}
                    icon={on ? <ShieldIcon /> : undefined}
                    label={on ? retention[locale].label : retention[locale].remove}
                    disabled={blocked || selection.rows.every(row => !!row.protected === on)}
                    onClick={() => void collection.protect(on, selection.rows)}
                  />
                ))}
                <MenuItem
                  label={locale === 'zh' ? '清理元数据' : 'Clean metadata'}
                  disabled={blocked}
                  onClick={() => ops.command('clean')}
                />
                <PhotoTools
                  ids={selection.rows.map(x => x.id)}
                  member={selection.rows.every(x => x.member)}
                  position={selection.rows[0]?.position}
                />
                <MenuItem
                  label={locale === 'zh' ? '下载所选图片' : 'Download selected'}
                  disabled={blocked}
                  onClick={() => ops.command('export')}
                />
                <MenuItem label={i.clear} disabled={!count} onClick={() => selection.reset(true)} />
                <MenuSeparator />
                {viewMenu}
                {resizeMenu}
                <MenuSeparator />
                <MenuItem
                  label={albumID() ? (zh ? '删除原图' : 'Delete originals') : labels.delete}
                  tone="danger"
                  disabled={blocked}
                  onClick={() => ops.command('delete')}
                />
              </Menu>
            </SelectionBar>
          </div>
        ) : (
          <>
            <ToolbarGroup className={styles.query}>
              <SearchField
                className={styles.search}
                aria-label={text.search}
                placeholder={text.search}
                clearLabel={text.clear}
                value={term}
                onValueChange={collection.setTerm}
                loading={collection.loading && !page.images.length}
                autoComplete="off"
              />
              <FilterPanel {...props} button={filter} compact={small} count={items.length} />
              {!albumID() && (
                <Menu
                  label={text.sort}
                  trigger={
                    <ToolIcon aria-label={text.sort + ' · ' + text[sort as (typeof sorts)[number]]}>
                      <SortAscendingIcon />
                    </ToolIcon>
                  }
                >
                  <MenuRadioGroup value={sort} onValueChange={v => collection.setSort(v)}>
                    {sorts.map(key => (
                      <MenuRadioItem key={key} value={key} label={text[key]} />
                    ))}
                  </MenuRadioGroup>
                </Menu>
              )}
            </ToolbarGroup>
            <ToolbarGroup className={styles.commands}>
              {!small && (
                <>
                  <ButtonGroup variant="secondary" aria-label={i.view}>
                    <ToolIcon
                      aria-label={i.grid}
                      aria-pressed={d.view === 'grid'}
                      onClick={() => d.change('grid')}
                    >
                      <SquaresFourIcon />
                    </ToolIcon>
                    <ToolIcon
                      aria-label={i.list}
                      aria-pressed={d.view === 'list'}
                      onClick={() => d.change('list')}
                    >
                      <ListIcon />
                    </ToolIcon>
                  </ButtonGroup>
                  {d.view === 'grid' && <ThumbnailSize value={d.size} zh={zh} onChange={d.resize} />}
                </>
              )}
              {compact ? (
                <ToolIcon data-select-images="" ref={enter} aria-label={text.select} onClick={toggle}>
                  <CheckSquareIcon />
                </ToolIcon>
              ) : (
                <Button
                  data-select-images=""
                  ref={enter}
                  variant="ghost"
                  icon={<CheckSquareIcon />}
                  onClick={toggle}
                >
                  {text.select}
                </Button>
              )}
              <Menu
                label={text.more}
                align="end"
                trigger={
                  <ToolIcon aria-label={text.more}>
                    <DotsThreeIcon />
                  </ToolIcon>
                }
              >
                {small && (
                  <>
                    {viewMenu}
                    {resizeMenu}
                  </>
                )}
                <MenuItem label={text.manage} icon={<TagIcon />} onClick={ops.manage} />
              </Menu>
            </ToolbarGroup>
          </>
        )}
        <ToolIcon
          ref={d.trigger}
          aria-label={d.open ? i.hidePanel : i.showPanel}
          aria-expanded={d.open}
          aria-controls={d.docked ? d.id : undefined}
          variant={d.open ? 'secondary' : 'ghost'}
          onClick={() => d.toggle(!d.open)}
        >
          <SidebarSimpleIcon style={{ transform: 'scaleX(-1)' }} />
        </ToolIcon>
      </Toolbar>
      <FilterChips {...props} items={items} button={filter} limit={small ? 1 : width < 680 ? 2 : 3} />
      {count > 100 && (
        <InlineNotice live="assertive" tone="warning">
          {text.max}
        </InlineNotice>
      )}
    </>
  )
}
