import { useEffect, useState } from 'react'
import { QRCodeCanvas } from 'qrcode.react'
import { write } from '@gofurry/account/client'
import { Dialog } from '../../ui/floating/Dialog'
import { Menu, MenuItem } from '../../ui/floating/Menu'
import { Button } from '../../ui/actions/Actions'
import { Checkbox } from '../../ui/choices/Choices'
import { TextField } from '../../ui/fields/TextField'
import { Select } from '../../ui/fields/Select'
import { sharesPath } from '../../app/routes/paths'
import { Cover, useAlbums } from './Collections'
import css from './Collections.module.scss'

export type Source = { kind: 'image' | 'selection' | 'album' | 'folder'; images?: string[]; target?: string }
type Options = {
  title: string
  description: string
  download: string
  strip: boolean
  nsfw: boolean
  allow_save: boolean
  bulk: boolean
  identity_visible: boolean
  names: boolean
  credits: boolean
  paths: boolean
  expires: string | null
}
type Result = { slug: string; expires: string | null }
export type LinkRecord = Source &
  Options &
  Result & {
    id: string
    version: number
    total: number
    blocked: number
    cover?: string
    sync: boolean
    status: string
    locked: boolean
    visits: number
    downloads: number
    last_visit?: string
  }
const names = {
  image: ['单图', 'Image'],
  selection: ['多图', 'Selection'],
  album: ['相册', 'Album'],
  folder: ['文件夹', 'Folder'],
  view: ['仅查看', 'View only'],
  preview: ['下载预览图', 'Preview downloads'],
  original: ['下载原图', 'Original downloads'],
  active: ['有效', 'Active'],
  paused: ['已暂停', 'Paused'],
  restricted: ['平台限制', 'Restricted'],
  expired: ['已过期', 'Expired'],
  revoked: ['已撤销', 'Revoked'],
  album_limit: ['相册已满', 'Album limit reached'],
  link_limit: ['已达到分享数量上限，请撤销不再使用的链接。', 'Link limit reached. Revoke unused links.'],
  item_limit: ['图片超出单条分享数量上限。', 'Too many photos for a link.'],
  privacy_unsupported: [
    '部分原图无法安全处理，请改为预览图或明确允许原始文件。',
    'Some originals cannot be cleaned. Choose previews or explicitly allow raw files.',
  ],
  share_empty: ['请先添加图片。', 'Add photos first.'],
  share_expiry: ['请选择未来的时间。', 'Choose a future time.'],
  gallery_changed: ['资源已变化，请刷新。', 'Content changed. Reload and retry.'],
  rotate: ['重新生成', 'Regenerate'],
  revoke: ['撤销', 'Revoke'],
  resume: ['恢复', 'Resume'],
  pause: ['暂停', 'Pause'],
}
const text = (z: boolean, id: string) =>
  names[id as keyof typeof names]?.[z ? 0 : 1] ??
  (z ? '操作失败，请刷新重试。' : 'Could not complete. Reload and retry.')
const href = (s: Result) => location.origin + '/s/' + s.slug
const expiry = (z: boolean, s: Result) =>
  s.expires ? new Date(s.expires).toLocaleString() : z ? '永久' : 'No expiry'
const send = <T,>(tag: string, data: object, signal?: AbortSignal) =>
  write<T>(tag, 'gallery/shares', 'POST', data, signal)
function Copies({ link, title, password }: { link: Result; title: string; password?: string }) {
  const { zh: z } = useAlbums()
  const [message, say] = useState('')
  const url = href(link)
  const copy = (v: string) =>
    navigator.clipboard.writeText(v).then(
      () => say(z ? '已复制' : 'Copied'),
      () => say(z ? '请手动复制' : 'Copy manually'),
    )
  return (
    <div className={css.form}>
      <QRCodeCanvas value={url} size={152} marginSize={3} />
      <a href={url} target="_blank" rel="noreferrer">
        {url}
      </a>
      <span>
        {expiry(z, link)} {password && <strong>{(z ? '访问密码 ' : 'Password ') + password}</strong>}
      </span>
      <div className={css.tools}>
        <Button onClick={() => void copy(url)}>{z ? '复制链接' : 'Copy link'}</Button>
        {password && <Button onClick={() => void copy(password)}>{z ? '复制密码' : 'Copy password'}</Button>}
        <Button
          onClick={() =>
            void copy(
              [title, url, password && (z ? '访问密码 ' : 'Password ') + password, expiry(z, link)]
                .filter(Boolean)
                .join('\n'),
            )
          }
        >
          {z ? '复制分享信息' : 'Copy details'}
        </Button>
        <a href={sharesPath}>{z ? '管理分享' : 'Manage links'}</a>
      </div>
      <small role="status">{message}</small>
    </div>
  )
}
function localDate(date: Date) {
  return new Date(date.valueOf() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ')
}
export function Sharing({
  source,
  previous: p,
  close,
}: {
  source: Source
  previous?: LinkRecord
  close: () => void
}) {
  const { tag, zh: z, refresh } = useAlbums()
  const [d, update] = useState<Options>({
    title: p?.title ?? '',
    description: p?.description ?? '',
    download: p?.download ?? 'view',
    strip: p?.strip ?? true,
    allow_save: p?.allow_save ?? false,
    bulk: p?.bulk ?? false,
    paths: p?.paths ?? false,
    credits: p?.credits ?? false,
    names: p?.names ?? false,
    identity_visible: p?.identity_visible ?? false,
    nsfw: p?.nsfw ?? false,
    expires: p?.expires ?? null,
  })
  const [sync, toggle] = useState(p?.sync ?? source.kind === 'album')
  const [rating, rate] = useState(p ? (p.nsfw ? 'NSFW' : 'SFW') : '')
  const [lock, setLock] = useState(p?.locked ?? false)
  const [password, setPassword] = useState('')
  const [duration, durationTo] = useState(p ? 'keep' : '168')
  const [custom, setTime] = useState(localDate(new Date(Date.now() + 86400000)))
  const [result, done] = useState<Result>()
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const field = (part: Partial<Options>) => update({ ...d, ...part })
  const check = (
    key: 'strip' | 'bulk' | 'allow_save' | 'paths' | 'names' | 'credits' | 'identity_visible',
    label: string,
  ) => <Checkbox label={label} checked={d[key]} onCheckedChange={v => field({ [key]: v })} />
  const list = (values: string[], labels: string[]) => values.map((value, i) => ({ value, label: labels[i] }))
  const label = p ? (z ? '更新分享' : 'Update link') : z ? '创建分享' : 'Create link'
  async function submit() {
    if (busy) return
    setBusy(true)
    fail('')
    try {
      const until =
        duration === 'custom'
          ? new Date(custom.replace(' ', 'T'))
          : duration === 'keep'
            ? null
            : Number(duration)
              ? new Date(Date.now() + Number(duration) * 3600000)
              : null
      if (until && (!Number.isFinite(until.valueOf()) || until.valueOf() <= Date.now()))
        throw Error('share_expiry')
      const expires = duration === 'keep' ? p?.expires : (until?.toISOString() ?? null)
      done(
        await send<Result>(tag, {
          action: p ? 'edit' : 'create',
          kind: source.kind,
          images: source.images,
          target: source.target,
          id: p?.id,
          version: p?.version,
          sync,
          options: { ...d, expires, nsfw: rating === 'NSFW' },
          password: lock ? password || undefined : '',
        }),
      )
      refresh()
    } catch (e) {
      fail(text(z, (e as Error).message))
    } finally {
      setBusy(false)
    }
  }
  const downloads = ['view', 'preview', 'original']
  return (
    <Dialog
      open
      title={result ? (z ? '分享链接' : 'Share link') : label}
      closeLabel={z ? '关闭' : 'Close'}
      onOpenChange={v => {
        if (!v && !busy) close()
      }}
      footer={
        !result && (
          <>
            <Button variant="ghost" onClick={close}>
              {z ? '取消' : 'Cancel'}
            </Button>
            <Button
              variant="primary"
              disabled={
                !rating ||
                (lock &&
                  ((!password && !p?.locked) ||
                    (!!password && Array.from(password).length < 4) ||
                    new TextEncoder().encode(password).length > 64))
              }
              loading={busy}
              onClick={() => void submit()}
            >
              {label}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <Copies title={d.title} password={lock ? password : undefined} link={result} />
      ) : (
        <div className={css.form}>
          <TextField
            label={z ? '分享标题（可选）' : 'Title (optional)'}
            maxLength={150}
            value={d.title}
            onChange={e => field({ title: e.target.value })}
          />
          <Select
            label={z ? '有效期' : 'Expires'}
            value={duration}
            onValueChange={durationTo}
            options={[
              ...(p ? [{ value: 'keep', label: expiry(z, p) }] : []),
              ...list(
                ['1', '24', '168', '720', '0', 'custom'],
                z
                  ? ['1 小时', '1 天', '7 天', '30 天', '永久', '自定义']
                  : ['1 hour', '1 day', '7 days', '30 days', 'Never', 'Custom'],
              ),
            ]}
          />
          {duration === 'custom' && (
            <TextField
              label={z ? '本地时间 YYYY-MM-DD HH:mm' : 'Local time YYYY-MM-DD HH:mm'}
              value={custom}
              onChange={e => setTime(e.target.value)}
            />
          )}
          <Checkbox label={z ? '访问密码' : 'Require password'} checked={lock} onCheckedChange={setLock} />
          {lock && (
            <div className={css.tools}>
              <TextField
                autoComplete="off"
                value={password}
                maxLength={64}
                label={
                  p?.locked
                    ? z
                      ? '新密码（留空不变）'
                      : 'New password (blank to keep)'
                    : z
                      ? '密码（至少 4 位）'
                      : 'Password (4+ characters)'
                }
                onChange={e => setPassword(e.target.value)}
              />
              <Button onClick={() => setPassword(crypto.randomUUID().slice(0, 8).toUpperCase())}>
                {z ? '生成' : 'Generate'}
              </Button>
            </div>
          )}
          <Select
            label={z ? '下载权限' : 'Downloads'}
            value={d.download}
            onValueChange={v => field({ download: v, allow_save: v !== 'view' && d.allow_save, strip: true })}
            options={list(
              downloads,
              downloads.map(v => text(z, v)),
            )}
          />
          {d.download === 'original' && (
            <>
              {check('strip', z ? '移除原图元数据' : 'Strip original metadata')}
              <small>
                {d.strip
                  ? z
                    ? '支持 16 MiB 内可安全清理的 JPEG、PNG、GIF 和 WebP。'
                    : 'Eligible JPEG, PNG, GIF and WebP up to 16 MiB.'
                  : z
                    ? '原件可能包含位置、设备、拍摄时间及其他个人信息。'
                    : 'Originals can include location, device, capture time and personal information.'}
              </small>
            </>
          )}
          {d.download !== 'view' && (
            <>
              {check('allow_save', z ? '允许保存到图库' : 'Allow saving to a gallery')}
              {d.allow_save && (
                <small>
                  {z
                    ? '保存后对方拥有独立副本，撤销分享也不会删除。'
                    : 'Saved copies remain independent after revocation.'}
                </small>
              )}
            </>
          )}
          <Select
            label={z ? '内容分级（按最高级）' : 'Highest content rating'}
            value={rating}
            disabled={p?.nsfw}
            onValueChange={rate}
            options={list(['', 'SFW', 'NSFW'], [z ? '请选择' : 'Choose', 'SFW', 'NSFW'])}
          />
          {['album', 'folder'].includes(source.kind) && (
            <>
              <Checkbox
                disabled={!!p}
                label={z ? '同步后续变化' : 'Sync changes'}
                checked={sync}
                onCheckedChange={toggle}
              />
              {sync && (
                <small>
                  {z
                    ? '移出即停止分享。新增图片也会共享，未分级或替换内容须确认。'
                    : 'Removed items leave this link. New photos are shared. Unrated or replaced photos require confirmation.'}
                </small>
              )}
            </>
          )}
          <details>
            <summary>{z ? '更多设置' : 'More options'}</summary>
            <div className={css.form}>
              <TextField
                label={z ? '分享说明' : 'Description'}
                maxLength={2000}
                value={d.description}
                onChange={e => field({ description: e.target.value })}
              />
              {check('identity_visible', z ? '显示我的昵称' : 'Show my display name')}
              {check('names', z ? '显示文件名' : 'Show filenames')}
              {check('credits', z ? '显示作者和来源' : 'Show credits and source')}
              {source.kind === 'folder' && check('paths', z ? '显示子目录层级' : 'Show subfolder paths')}
              {d.download !== 'view' && check('bulk', z ? '允许批量下载' : 'Allow batch downloads')}
            </div>
          </details>
          {error && <span role="alert">{error}</span>}
        </div>
      )}
    </Dialog>
  )
}

type Member = { image: string; alias: string; content_id: string; name: string; blocked: boolean }
type List = { links: LinkRecord[]; limit: number; used: number; max: number }
export function Shares() {
  const { zh: z, tag, change, refresh, share } = useAlbums()
  const [rows, set] = useState<List>()
  const [page, go] = useState(0)
  const [filter, scope] = useState('')
  const [term, search] = useState('')
  const [error, fail] = useState('')
  const [modal, show] = useState<{ link: LinkRecord; action: string; items?: Member[]; overflow?: boolean }>()
  const [busy, wait] = useState(false)
  const target = new URLSearchParams(location.search).get('target') ?? undefined
  useEffect(() => {
    const c = new AbortController()
    const timer = setTimeout(
      () => {
        send<List>(tag, { action: 'list', target, filter, q: term, page }, c.signal)
          .then(data => {
            if (!c.signal.aborted) {
              set(data)
              fail('')
            }
          })
          .catch(() => {
            if (!c.signal.aborted) fail(text(z, ''))
          })
      },
      term ? 250 : 0,
    )
    return () => {
      clearTimeout(timer)
      c.abort()
    }
  }, [tag, change, target, page, filter, term, z])
  async function act(link: LinkRecord, action: string, m?: Member, adult = false) {
    if (busy) return
    wait(true)
    fail('')
    try {
      const r = await send<Result & { items: Member[]; overflow: boolean }>(tag, {
        id: link.id,
        version: link.version,
        action,
        item: m?.alias,
        content: m?.content_id,
        adult,
      })
      if (action === 'items') {
        refresh()
        show({ link, action, items: r.items, overflow: r.overflow })
        return
      }
      show(action === 'rotate' ? { link: { ...link, ...r }, action: 'copy' } : undefined)
      refresh()
    } catch (e) {
      fail(text(z, (e as Error).message))
    } finally {
      wait(false)
    }
  }
  const title = z ? '分享管理' : 'Shared links',
    copy = z ? '链接与二维码' : 'Link and QR code',
    items = z ? '查看图片' : 'View photos'
  const close = () => show(undefined)
  return (
    <main className={css.page} data-workspace-design="" data-surface="canvas">
      <div className={css.tools}>
        <h1>
          {title} <small>{rows && rows.used + ' / ' + rows.limit}</small>
        </h1>
        {target && <a href={sharesPath}>{z ? '全部分享' : 'All links'}</a>}
        <TextField
          type="search"
          label={z ? '搜索标题' : 'Search titles'}
          hideLabel
          placeholder={z ? '搜索标题' : 'Search titles'}
          value={term}
          onChange={e => {
            search(e.target.value)
            go(0)
          }}
        />
        <Select
          hideLabel
          label={z ? '状态' : 'Status'}
          value={filter}
          onValueChange={v => {
            scope(v)
            go(0)
          }}
          options={['', 'active', 'paused', 'expired', 'revoked', 'restricted'].map(value => ({
            value,
            label: value ? text(z, value) : z ? '全部' : 'All',
          }))}
        />
      </div>
      {error && <span role="alert">{error}</span>}
      {!rows && !error && <p role="status">…</p>}
      {rows && !rows.links.length && <p>{z ? '没有匹配的分享' : 'No matching links'}</p>}
      {rows?.links.slice(0, 30).map(l => (
        <div className={css.line} key={l.id}>
          <Cover id={l.cover} tag={tag} />
          <section>
            <strong>{l.title || text(z, l.kind)}</strong>
            <small>
              {text(z, l.kind)} · {l.total} {z ? '张' : 'photos'} · {text(z, l.download)}{' '}
              {l.locked && (z ? ' · 密码' : ' · Password')}{' '}
              {l.blocked > 0 && ' · ' + l.blocked + (z ? ' 待确认' : ' pending')}
            </small>
          </section>
          <section>
            {text(z, l.status)} · {expiry(z, l)}
            <small style={{ display: 'block' }}>
              {z ? '访问 ' : 'Visits '}
              {l.visits} · {z ? '下载请求 ' : 'Download requests '}
              {l.downloads} {l.last_visit && ' · ' + new Date(l.last_visit).toLocaleString()}
            </small>
          </section>
          {l.status !== 'revoked' && l.status !== 'restricted' && (
            <>
              <Button size="sm" onClick={() => show({ link: l, action: 'copy' })}>
                {copy}
              </Button>
              <Menu
                label={title}
                trigger={
                  <Button size="sm" aria-label={title + ' ' + l.title}>
                    •••
                  </Button>
                }
              >
                <MenuItem
                  label={z ? '预览访客页面' : 'Open visitor page'}
                  onClick={() => window.open(href(l), '_blank', 'noopener,noreferrer')}
                />
                <MenuItem label={items} onClick={() => void act(l, 'items')} />
                {l.download !== 'view' && (
                  <MenuItem
                    label={z ? '收回下载与信息展示权限' : 'Restrict to private display'}
                    onClick={() => void act(l, 'restrict')}
                  />
                )}
                <MenuItem label={z ? '编辑分享' : 'Edit link'} onClick={() => share(l, l)} />
                {l.status !== 'expired' && (
                  <MenuItem
                    label={text(z, l.status === 'paused' ? 'resume' : 'pause')}
                    onClick={() => void act(l, l.status === 'paused' ? 'resume' : 'pause')}
                  />
                )}
                {['rotate', 'revoke'].map(action => (
                  <MenuItem
                    key={action}
                    tone="danger"
                    label={text(z, action)}
                    onClick={() => show({ link: l, action })}
                  />
                ))}
              </Menu>
            </>
          )}
        </div>
      ))}
      {rows && (page > 0 || rows.links.length > 30) && (
        <div className={css.tools}>
          <Button disabled={!page} onClick={() => go(page - 1)}>
            {z ? '上一页' : 'Previous'}
          </Button>
          {page + 1}
          <Button disabled={rows.links.length <= 30} onClick={() => go(page + 1)}>
            {z ? '下一页' : 'Next'}
          </Button>
        </div>
      )}
      {modal && (
        <Dialog
          open
          title={modal.action === 'copy' ? copy : modal.items ? items : text(z, modal.action)}
          closeLabel={z ? '关闭' : 'Close'}
          onOpenChange={v => {
            if (!v) close()
          }}
        >
          {modal.action === 'copy' ? (
            <Copies link={modal.link} title={modal.link.title} />
          ) : modal.items ? (
            <>
              {modal.overflow && (
                <p>
                  {z ? '已达分享上限，新增图片暂不共享。' : 'Link limit reached. Extra photos are excluded.'}
                </p>
              )}
              {modal.items.some(m => m.blocked) && (
                <p>
                  {z
                    ? '确认后会向访客展示当前版本，请先核对图片及分级。'
                    : 'Verify each photo and its rating before sharing the current version.'}
                </p>
              )}
              {!modal.items.length && <p>{z ? '暂无可用图片' : 'No available photos'}</p>}
              {modal.items.map(m => (
                <div key={m.alias} className={css.line}>
                  <Cover tag={tag} id={m.image} />
                  <section>{m.name}</section>
                  {m.blocked &&
                    [false, true].map(adult => (
                      <Button
                        size="sm"
                        disabled={busy}
                        key={String(adult)}
                        onClick={() => void act(modal.link, 'confirm', m, adult)}
                      >
                        {z ? '确认共享 ' : 'Approve '}
                        {adult ? 'NSFW' : 'SFW'}
                      </Button>
                    ))}
                </div>
              ))}
            </>
          ) : (
            <div className={css.form}>
              <p>
                {z
                  ? '当前链接将永久失效，此操作无法撤销。'
                  : 'The current URL will stop working permanently.'}
              </p>
              <Button disabled={busy} onClick={() => void act(modal.link, modal.action)}>
                {text(z, modal.action)}
              </Button>
            </div>
          )}
          {error && <span role="alert">{error}</span>}
        </Dialog>
      )}
    </main>
  )
}
