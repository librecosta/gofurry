import { useEffect, useRef, useState } from 'react'
import { AccountError, write } from '@gofurry/account/client'
import { FolderIcon } from '@phosphor-icons/react/dist/csr/Folder'
import type { Locale } from '../../i18n/preferences'
import { Button } from '../../ui/actions/Actions'
import { Checkbox } from '../../ui/choices/Choices'
import { PageHeader } from '../../ui/components/PageHeader'
import { ScrollArea } from '../../ui/components/ScrollArea'
import { SearchField } from '../../ui/fields/SearchField'
import { List, ListItem } from '../../ui/display/List'
import { Breadcrumb } from '../../ui/navigation/Breadcrumb'
import { EmptyState, ErrorState } from '../../ui/feedback/States'
import { LoadingState } from '../../ui/feedback/Loading'
import { ToastProvider, useToast } from '../../ui/feedback/Toast'
import { Dialog } from '../../ui/floating/Dialog'
import { MenuItem } from '../../ui/floating/Menu'
import { trashPath } from '../../app/routes/paths'
import { bytes } from '../gallery/uploads/bytes'
import { retention } from '../gallery/protection'
import layout from '../overview/Overview.module.scss'
import { access, change, manifest, type Entry, type Selection, type Page } from './resources'
import { Removal } from './Removal'
import styles from './Resources.module.scss'

type Props = { tag: string; locale: Locale }
function Picture({ tag, item, large = false }: { tag: string; item: Entry; large?: boolean }) {
  const ref = useRef<HTMLImageElement>(null)
  const [url, set] = useState(''),
    [retry, again] = useState(0)
  useEffect(() => {
    const op = new AbortController()
    const sign = () => {
      void access(tag, item, large ? 'preview' : 'thumbnail', op.signal)
        .then(link => {
          if (!op.signal.aborted) set(link)
        })
        .catch(() => {
          if (!op.signal.aborted) set('failed')
        })
    }
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(items => {
            if (items.some(row => row.isIntersecting)) {
              observer?.disconnect()
              sign()
            }
          })
    if (observer) observer.observe(ref.current!)
    else sign()
    return () => {
      observer?.disconnect()
      op.abort()
    }
  }, [tag, item, large, retry])
  return (
    <img
      ref={ref}
      className={large ? styles.preview : styles.thumb}
      alt={large || url === 'failed' ? item.name : ''}
      src={url && url !== 'failed' ? url : undefined}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!retry) again(1)
        else set('failed')
      }}
    />
  )
}
function targets(rows: Entry[]): Selection {
  return {
    folder_ids: rows.filter(r => r.kind === 'folder').map(r => r.id),
    image_ids: rows.filter(r => r.kind === 'image').map(r => r.id),
  }
}

export function RetainedList({
  tag,
  locale,
  plan = false,
  refresh,
}: Props & { plan?: boolean; refresh?: () => void }) {
  const zh = locale === 'zh',
    toast = useToast()
  const title = plan ? (zh ? '涉及资源' : 'Affected images') : zh ? '回收站' : 'Trash'
  const [trail, path] = useState<Entry[]>([]),
    [search, find] = useState(''),
    [markers, turn] = useState<string[]>([])
  const [page, set] = useState<Page>(),
    [error, fail] = useState(false),
    [reload, again] = useState(0),
    [busy, lock] = useState(false)
  const [picked, pick] = useState<string[]>([]),
    [preview, view] = useState<Entry>(),
    [purge, confirm] = useState<Selection>()
  const [direction, sort] = useState(false)
  const parent = trail.at(-1)?.id
  const running = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => running.current?.abort(), [])
  useEffect(() => {
    const op = new AbortController()
    set(undefined)
    fail(false)
    pick([])
    const timer = setTimeout(
      () =>
        void manifest(
          tag,
          { scope: plan ? 'plan' : 'trash', parent_id: parent, search, descending: direction },
          op.signal,
          markers.at(-1),
        )
          .then(res => {
            if (op.signal.aborted) return
            if (!res.items.length && markers.length) {
              turn(m => m.slice(0, -1))
              return
            }
            set(res)
          })
          .catch(() => {
            if (!op.signal.aborted) fail(true)
          }),
      search ? 250 : 0,
    )
    return () => {
      clearTimeout(timer)
      op.abort()
    }
  }, [tag, plan, parent, search, markers, reload, direction])
  function reset() {
    view(undefined)
    pick([])
    again(n => n + 1)
    refresh?.()
  }
  async function perform(kind: 'restore' | 'unprotect' | 'protect' | 'download', rows: Entry[]) {
    if (running.current) return
    const op = new AbortController()
    running.current = op
    lock(true)
    try {
      if (kind === 'download') {
        const a = document.createElement('a')
        a.href = await access(tag, rows[0], 'download', op.signal)
        a.download = rows[0].name
        a.referrerPolicy = 'no-referrer'
        a.click()
        return
      }
      if (kind === 'protect')
        await write(
          tag,
          'gallery/images/protection',
          'POST',
          { protected: true, ...targets(rows) },
          op.signal,
        )
      else
        await change(
          tag,
          kind,
          targets(rows),
          rows.length === 1 ? { trash_id: rows[0].trash_id } : {},
          op.signal,
        )
      reset()
      toast.show({
        message:
          kind === 'restore' ? (zh ? '已恢复' : 'Restored') : zh ? '已更新优先保留' : 'Protection updated',
        tone: 'success',
      })
    } catch (err) {
      if (!op.signal.aborted)
        toast.show({
          tone: 'error',
          message:
            err instanceof AccountError && err.message === 'restore_limit'
              ? zh
                ? '恢复将超过文件夹数量或层级限制。'
                : 'Restoring exceeds folder count or depth limits.'
              : err instanceof AccountError && err.message === 'protected_limit'
                ? retention[locale].limit
                : zh
                  ? '操作未完成，请刷新重试。'
                  : 'Could not complete the action. Refresh and try again.',
        })
    } finally {
      running.current = undefined
      lock(false)
    }
  }
  const rows = page?.items ?? [],
    selected = rows.filter(row => picked.includes(row.id))
  const restore = zh ? '恢复' : 'Restore',
    remove = zh ? '永久删除' : 'Delete permanently',
    download = zh ? '下载原图' : 'Download original'
  const date = (time: string, offset = 0) =>
    new Date(Date.parse(time) + offset * 86400000).toLocaleString(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  const details = (row: Entry) =>
    [
      [zh ? '根目录' : 'Root', ...row.path.map(p => p.name)].join(' / '),
      row.kind === 'image' ? bytes(row.bytes!, locale) : bytes(row.subtree_bytes ?? 0, locale),
      row.protected && (zh ? '优先保留' : 'Protected'),
      row.protected_files && (zh ? '优先保留 ' : 'Protected ') + row.protected_files,
      row.deleted_at && (zh ? '删除于 ' : 'Deleted ') + date(row.deleted_at),
      row.deleted_at && (zh ? '到期 ' : 'Expires ') + date(row.deleted_at, 30),
      row.pending_since &&
        (zh ? '待清理 · 最早复核 ' : 'Pending removal · earliest review ') + date(row.pending_since, 30),
    ]
      .filter(Boolean)
      .join(' · ')
  function navigate(next: Entry[]) {
    find('')
    turn([])
    path(next)
  }
  return (
    <div className={styles.content}>
      {!plan && (
        <>
          {!!trail.length && (
            <Breadcrumb
              label={title}
              items={[
                { id: 'root', label: title, href: trashPath },
                ...trail.map(r => ({ label: r.name, id: r.id, href: trashPath })),
              ]}
              overflowLabel={zh ? '更多路径' : 'More folders'}
              onNavigate={id => navigate(trail.slice(0, trail.findIndex(r => r.id === id) + 1))}
            />
          )}
          <div className={styles.tools}>
            <SearchField
              aria-label={zh ? '搜索回收站' : 'Search trash'}
              placeholder={zh ? '搜索回收站' : 'Search trash'}
              clearLabel={zh ? '清除搜索' : 'Clear search'}
              value={search}
              maxLength={100}
              onValueChange={value => {
                find(value)
                turn([])
                path([])
              }}
            />
            <Button
              variant="ghost"
              onClick={() => {
                sort(v => !v)
                turn([])
              }}
            >
              {direction ? (zh ? '最新添加' : 'Newest added') : zh ? '最早添加' : 'Oldest added'}
            </Button>
            {!trail.length && !search && !!rows.length && (
              <Button variant="ghost" tone="danger" disabled={busy} onClick={() => confirm({})}>
                {zh ? '清空回收站' : 'Empty trash'}
              </Button>
            )}
          </div>
        </>
      )}
      {!!rows.length && (
        <div className={styles.actions}>
          <Checkbox
            label={(zh ? '全选本页' : 'Select page') + (picked.length ? ' · ' + picked.length : '')}
            checked={picked.length === rows.length}
            indeterminate={picked.length > 0 && picked.length < rows.length}
            onCheckedChange={on => pick(on ? rows.map(r => r.id) : [])}
          />
          {plan ? (
            <Button disabled={busy || !picked.length} onClick={() => void perform('protect', selected)}>
              {retention[locale].label}
            </Button>
          ) : (
            <>
              <Button disabled={busy || !picked.length} onClick={() => void perform('restore', selected)}>
                {restore}
              </Button>
              <Button
                disabled={busy || !picked.length}
                tone="danger"
                variant="ghost"
                onClick={() => confirm(targets(selected))}
              >
                {remove}
              </Button>
            </>
          )}
        </div>
      )}
      {error ? (
        <ErrorState
          title={zh ? '读取失败' : 'Unable to load'}
          actions={<Button onClick={reset}>{zh ? '重试' : 'Retry'}</Button>}
        />
      ) : !page ? (
        <LoadingState label={title} />
      ) : !rows.length ? (
        <EmptyState
          title={
            plan || search || parent ? (zh ? '没有资源' : 'No items') : zh ? '回收站为空' : 'Trash is empty'
          }
        />
      ) : (
        <List aria-label={title}>
          {rows.map(row => (
            <ListItem
              key={row.id}
              title={row.name}
              wrap
              description={details(row)}
              selected={picked.includes(row.id)}
              selection={
                <Checkbox
                  aria-label={row.name}
                  checked={picked.includes(row.id)}
                  onCheckedChange={on =>
                    pick(ids => (on ? [...ids, row.id] : ids.filter(id => id !== row.id)))
                  }
                />
              }
              leading={row.kind === 'folder' ? <FolderIcon size={24} /> : <Picture tag={tag} item={row} />}
              onClick={() => (row.kind === 'folder' ? navigate([...trail, row]) : view(row))}
              menu={{
                label: (zh ? '操作 ' : 'Actions ') + row.name,
                children: (
                  <>
                    {row.kind === 'image' && (
                      <MenuItem label={download} onClick={() => void perform('download', [row])} />
                    )}
                    {plan ? (
                      <MenuItem
                        label={retention[locale].label}
                        onClick={() => void perform('protect', [row])}
                      />
                    ) : (
                      <>
                        <MenuItem label={restore} onClick={() => void perform('restore', [row])} />
                        {row.protected && (
                          <MenuItem
                            label={retention[locale].remove}
                            onClick={() => void perform('unprotect', [row])}
                          />
                        )}
                        <MenuItem label={remove} tone="danger" onClick={() => confirm(targets([row]))} />
                      </>
                    )}
                  </>
                ),
              }}
            />
          ))}
        </List>
      )}
      {(!!markers.length || page?.next) && (
        <div className={styles.actions}>
          <Button disabled={!markers.length} onClick={() => turn(m => m.slice(0, -1))}>
            {zh ? '上一页' : 'Previous'}
          </Button>
          <Button disabled={!page?.next} onClick={() => turn(m => [...m, page!.next!])}>
            {zh ? '下一页' : 'Next'}
          </Button>
        </div>
      )}
      {purge && (
        <Removal
          locale={locale}
          tag={tag}
          action={purge.image_ids ? 'purge' : 'empty'}
          targets={purge}
          close={() => confirm(undefined)}
          refresh={reset}
        />
      )}
      {preview && (
        <Dialog
          open
          onOpenChange={open => {
            if (!open) view(undefined)
          }}
          title={preview.name}
          closeLabel={zh ? '关闭' : 'Close'}
          footer={
            <>
              <Button disabled={busy} onClick={() => void perform('download', [preview])}>
                {download}
              </Button>
              <Button disabled={busy} onClick={() => void perform(plan ? 'protect' : 'restore', [preview])}>
                {plan ? retention[locale].label : restore}
              </Button>
            </>
          }
        >
          <Picture tag={tag} item={preview} large />
          <p className={styles.detail}>{details(preview)}</p>
        </Dialog>
      )}
    </div>
  )
}
export default function Trash(props: Props) {
  const title = props.locale === 'zh' ? '回收站' : 'Trash'
  return (
    <ToastProvider label={title} closeLabel={props.locale === 'zh' ? '关闭' : 'Close'}>
      <main className={layout.overview} data-workspace-design="" data-surface="canvas">
        <ScrollArea className={layout.scroll} label={title}>
          <PageHeader as="h1" title={title} />
          <RetainedList {...props} />
        </ScrollArea>
      </main>
    </ToastProvider>
  )
}
