import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/csr/LockSimple'
import { ArrowSquareOutIcon } from '@phosphor-icons/react/dist/csr/ArrowSquareOut'
import { QrCodeIcon } from '@phosphor-icons/react/dist/csr/QrCode'
import { LinkIcon } from '@phosphor-icons/react/dist/csr/Link'
import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/csr/DownloadSimple'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { PauseIcon } from '@phosphor-icons/react/dist/csr/Pause'
import { PlayIcon } from '@phosphor-icons/react/dist/csr/Play'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { EyeIcon } from '@phosphor-icons/react/dist/csr/Eye'
import { GavelIcon } from '@phosphor-icons/react/dist/csr/Gavel'
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'

import { useRef } from 'react'
import { Badge, type BadgeProps } from '../../ui/display/Badge'
import { PageHeader } from '../../ui/components/PageHeader'
import { SearchField } from '../../ui/fields/SearchField'
import { Textarea } from '../../ui/fields/Textarea'
import { LoadingState } from '../../ui/feedback/Loading'
import { EmptyState, ErrorState } from '../../ui/feedback/States'
import { useToast } from '../../ui/feedback/Toast'
import { Tooltip } from '../../ui/floating/Tooltip'
import { useEffect, useState } from 'react'
import { qrFilename, shareURL } from './shareLink'
import { QRCodeCanvas } from 'qrcode.react'
import { write } from '@gofurry/account/client'
import { Dialog } from '../../ui/floating/Dialog'
import { Menu, MenuItem, MenuSeparator } from '../../ui/floating/Menu'
import { Button, IconButton } from '../../ui/actions/Actions'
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
import { Decisions, type Notice } from './Decisions'
type Result = { id: string; slug?: string | null; expires: string | null }
export type LinkRecord = Source &
  Options &
  Result & {
    id: string
    version: number
    total: number
    blocked: number
    notices?: Notice[]
    limited?: number
    effective?: boolean
    cover?: string
    sync: boolean
    status: string
    phase?: string
    recover_until?: string | null
    revoked_at?: string | null
    compacted_at?: string | null
    locked: boolean
    visits: number
    downloads: number
    created_at: string
    last_visit?: string
  }
const names = {
  share_restricted: [
    '平台限制生效中，请在分享管理查看详情。',
    'Sharing is restricted. Check Shared links for details.',
  ],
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
  partial: ['部分受限', 'Partially restricted'],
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
  forget: ['删除记录', 'Delete record'],
  extend: ['延长有效期', 'Extend link'],
  resume: ['恢复', 'Resume'],
  pause: ['暂停', 'Pause'],
}
const text = (z: boolean, id: string) =>
  names[id as keyof typeof names]?.[z ? 0 : 1] ??
  (z ? '操作失败，请刷新重试。' : 'Could not complete. Reload and retry.')
const expiry = (z: boolean, s: Pick<Result, 'expires'>) =>
  s.expires
    ? new Date(s.expires).toLocaleString(z ? 'zh-CN' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })
    : z
      ? '永久'
      : 'No expiry'
const send = <T,>(tag: string, data: object, signal?: AbortSignal) =>
  write<T>(tag, 'gallery/shares', 'POST', data, signal)
function useCopyText(z: boolean) {
  const toast = useToast()
  return async (v: string) => {
    try {
      await navigator.clipboard.writeText(v)
      toast.show({ tone: 'success', message: z ? '已复制' : 'Copied' })
    } catch {
      toast.show({ tone: 'error', message: z ? '复制失败，请手动复制' : 'Select and copy manually' })
    }
  }
}
function Copies({
  link,
  title,
  password,
  active = true,
}: {
  link: Result
  title: string
  password?: string
  active?: boolean
}) {
  const { zh: z } = useAlbums()
  const copy = useCopyText(z)
  const ref = useRef<HTMLCanvasElement>(null)
  const url = shareURL(link.slug)
  function download() {
    if (!url || !ref.current) return
    const a = document.createElement('a')
    a.href = ref.current!.toDataURL('image/png')
    a.download = qrFilename(password ? title.split(password).join('') : title, link.id, z)
    a.click()
  }
  return (
    <div className={css.form}>
      <strong className={css.qrTitle}>{title}</strong>
      {active && !url && (
        <div role="alert">
          <p>{z ? '无法读取分享链接，请重新加载后再试。' : 'Share link unavailable. Reload to try again.'}</p>
          <Button onClick={() => location.reload()}>{z ? '重新加载' : 'Reload'}</Button>
        </div>
      )}
      {active && url && (
        <>
          <QRCodeCanvas
            ref={ref}
            value={url}
            size={492}
            marginSize={4}
            level="M"
            style={{ width: 180, height: 180 }}
          />
          <TextField
            readOnly
            label={z ? '分享链接' : 'Share link'}
            hideLabel
            value={url}
            onFocus={e => e.currentTarget.select()}
            action={{
              label: z ? '复制链接' : 'Copy link',
              icon: <CopyIcon />,
              onClick: () => void copy(url),
            }}
          />
        </>
      )}
      {password && (
        <TextField
          readOnly
          label={z ? '访问密码' : 'Password'}
          value={password}
          action={{
            label: z ? '复制密码' : 'Copy password',
            icon: <CopyIcon />,
            onClick: () => void copy(password),
          }}
        />
      )}
      <small className={css.qrTitle}>
        {link.expires ? (z ? '有效期至 ' : 'Expires ') + expiry(z, link) : expiry(z, link)}
      </small>
      {active && url && (
        <div className={css.qrButtons}>
          <Button icon={<DownloadSimpleIcon />} onClick={download}>
            {z ? '保存二维码' : 'Save QR code'}
          </Button>
          <Button
            variant="primary"
            icon={<CopyIcon />}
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
        </div>
      )}
      {location.pathname !== sharesPath && (
        <a className={css.qrTitle} href={sharesPath}>
          {z ? '管理分享' : 'Manage links'}
        </a>
      )}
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
  const [more, expand] = useState(false)
  const [sync, toggle] = useState(p?.sync ?? source.kind === 'album')
  const [rating, rate] = useState(p ? (p.nsfw ? 'NSFW' : 'SFW') : '')
  const [lock, setLock] = useState(p?.locked ?? false)
  const [password, setPassword] = useState('')
  const [duration, durationTo] = useState(p && !p.recover_until ? 'keep' : '168')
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
  const paused = p?.phase === 'paused' || p?.status === 'paused'
  const label = p?.recover_until
    ? text(z, 'extend')
    : p
      ? z
        ? '更新分享'
        : 'Update link'
      : z
        ? '创建分享'
        : 'Create link'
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
      title={
        result && paused
          ? z
            ? '已更新暂停的分享'
            : 'Paused link updated'
          : result
            ? z
              ? '分享链接'
              : 'Share link'
            : label
      }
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
        <Copies
          active={!paused}
          title={d.title || text(z, source.kind)}
          password={lock ? password : undefined}
          link={result}
        />
      ) : (
        <div className={css.form}>
          <small>
            {p?.recover_until && (
              <>
                {(z ? '可恢复至 ' : 'Recover by ') + expiry(z, { ...p, expires: p.recover_until })}
                {paused && (z ? ' · 延期后仍暂停' : ' · Stays paused after extension')}
                <br />
              </>
            )}
            {text(z, source.kind)}
            {source.images?.length ? ' · ' + source.images.length + (z ? ' 张' : ' photos') : ''}
          </small>
          <TextField
            label={z ? '分享标题（可选）' : 'Title (optional)'}
            maxLength={150}
            value={d.title}
            onChange={e => field({ title: e.target.value })}
          />
          <div className={css.fields}>
            {' '}
            <Select
              label={z ? '内容分级（按最高级）' : 'Highest content rating'}
              value={rating}
              disabled={p?.nsfw}
              onValueChange={rate}
              options={list(
                ['', 'SFW', 'NSFW'],
                [
                  z ? '请选择' : 'Choose',
                  z ? '普通内容 · SFW' : 'General · SFW',
                  z ? '成人内容 · NSFW' : 'Adult · NSFW',
                ],
              )}
            />
            <Select
              label={z ? '有效期' : 'Expires'}
              value={duration}
              onValueChange={durationTo}
              options={[
                ...(p && !p.recover_until ? [{ value: 'keep', label: expiry(z, p) }] : []),
                ...list(
                  ['1', '24', '168', '720', '0', 'custom'],
                  z
                    ? ['1 小时', '1 天', '7 天', '30 天', '永久', '自定义']
                    : ['1 hour', '1 day', '7 days', '30 days', 'Never', 'Custom'],
                ),
              ]}
            />
          </div>
          {duration === 'custom' && (
            <TextField
              label={z ? '本地时间 YYYY-MM-DD HH:mm' : 'Local time YYYY-MM-DD HH:mm'}
              value={custom}
              onChange={e => setTime(e.target.value)}
            />
          )}
          <Checkbox label={z ? '访问密码' : 'Require password'} checked={lock} onCheckedChange={setLock} />
          {lock && (
            <div className={css.secret}>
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
          <Button variant="ghost" aria-expanded={more} onClick={() => expand(!more)}>
            {more ? (z ? '收起设置' : 'Fewer options') : z ? '更多设置' : 'More options'}
          </Button>
          {more && (
            <div className={css.form}>
              <Textarea
                rows={3}
                label={z ? '分享说明' : 'Description'}
                maxLength={2000}
                value={d.description}
                onChange={e => field({ description: e.target.value })}
              />
              {check('identity_visible', z ? '显示我的昵称' : 'Show my display name')}
              {check('names', z ? '显示文件名' : 'Show filenames')}
              {check('credits', z ? '显示作者和来源' : 'Show credits and source')}
              {source.kind === 'folder' && check('paths', z ? '显示子目录层级' : 'Show subfolder paths')}
              {source.kind !== 'image' &&
                d.download !== 'view' &&
                check('bulk', z ? '允许批量下载' : 'Allow batch downloads')}
            </div>
          )}
          {error && <span role="alert">{error}</span>}
        </div>
      )}
    </Dialog>
  )
}

type Member = { image: string; alias: string; content_id: string; name: string; blocked: boolean }
type List = { notices?: Notice[]; links: LinkRecord[]; limit: number; used: number; max: number }
const statusTones: Record<string, BadgeProps['tone']> = {
  active: 'success',
  paused: 'warning',
  restricted: 'danger',
  partial: 'warning',
}

function decisionLabel(z: boolean, notices: Notice[], ratingOnly: boolean) {
  if (notices.every(n => n.appeal)) return z ? '查看申诉进度' : 'View appeal progress'
  if (ratingOnly) return z ? '查看分级纠正' : 'View rating correction'
  if (notices.length > 1) return z ? '查看限制详情' : 'View restriction details'
  return z ? '查看限制与申诉' : 'View restriction and appeal'
}

export function Shares() {
  const { zh: z, tag, change, refresh, share } = useAlbums()
  const copyToClipboard = useCopyText(z)
  const toast = useToast()
  const [loading, loadingNow] = useState(true)
  const [decisions, inspect] = useState<Notice[]>()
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
    loadingNow(true)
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
          .finally(() => {
            if (!c.signal.aborted) loadingNow(false)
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
      if (action === 'forget') {
        toast.show({ tone: 'success', message: z ? '已删除分享记录' : 'Link record deleted' })
        if (page && rows?.links.length === 1) go(page - 1)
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
      <PageHeader
        as="h1"
        title={title}
        className={css.heading}
        count={rows && rows.used + ' / ' + rows.limit}
        actions={
          <>
            <div className={css.search}>
              <SearchField
                hideLabel
                label={z ? '搜索标题' : 'Search titles'}
                placeholder={z ? '搜索标题' : 'Search titles'}
                value={term}
                clearLabel={z ? '清除搜索' : 'Clear search'}
                loading={loading}
                onValueChange={v => {
                  search(v)
                  go(0)
                }}
              />
            </div>
            <div className={css.status}>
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
                  label: value ? text(z, value) : z ? '全部状态' : 'All statuses',
                }))}
              />
            </div>
          </>
        }
      />
      {decisions && (
        <Decisions
          notices={decisions}
          tag={tag}
          z={z}
          close={() => {
            inspect(undefined)
            refresh()
          }}
        />
      )}
      {!!rows?.notices?.length && (
        <Button variant="ghost" size="sm" onClick={() => inspect(rows.notices)}>
          {z ? '账号分享受限 · 查看详情' : 'Account sharing restricted · Details'}
        </Button>
      )}
      {target && <a href={sharesPath}>{z ? '全部分享' : 'All links'}</a>}
      {error && !modal && (
        <ErrorState title={error} actions={<Button onClick={refresh}>{z ? '重试' : 'Retry'}</Button>} />
      )}
      {!rows && loading && <LoadingState centered label={z ? '正在加载' : 'Loading'} />}
      {rows && !loading && !error && !rows.links.length && (
        <EmptyState
          title={
            term || filter || target
              ? z
                ? '没有匹配的分享'
                : 'No matching links'
              : z
                ? '暂无分享'
                : 'No shared links'
          }
          icon={<LinkIcon />}
        />
      )}
      <div role="list" aria-label={title} aria-busy={loading}>
        {rows?.links.slice(0, 30).map(l => {
          const locked = !!rows.notices?.length || l.notices?.some(n => n.scope === 'share'),
            restricted =
              l.status === 'restricted' ||
              rows.notices?.some(n => n.scope === 'suspend') ||
              l.notices?.some(n => n.scope === 'share') ||
              (!!l.limited && l.total - l.blocked <= l.limited),
            url = shareURL(l.slug),
            active = l.status === 'active' && !restricted,
            paused = l.status === 'paused',
            name = l.title || text(z, l.kind)
          const status =
            l.status !== 'active' ? l.status : restricted ? 'restricted' : l.limited ? 'partial' : 'active'
          const notices = l.notices ?? []
          const ratingOnly = notices.every(n => n.scope === 'rating')
          const details = notices.length ? decisionLabel(z, notices, ratingOnly) : undefined
          const copyLink = z ? '复制链接' : 'Copy link',
            more = (z ? '分享操作' : 'Link actions') + ' · ' + name
          const count = l.total + (z ? ' 张' : l.total === 1 ? ' photo' : ' photos')
          const time = (value: string) => expiry(z, { expires: value })
          const history = l.status === 'expired' || l.status === 'revoked'
          const ended = history && !l.recover_until
          const deadline = l.recover_until && (z ? '可恢复至 ' : 'Recover by ') + time(l.recover_until)
          const date = l.status === 'revoked'
            ? l.revoked_at ? new Date(l.revoked_at).toLocaleDateString(z ? 'zh-CN' : 'en-GB') : ''
            : l.expires
            ? new Date(l.expires).toLocaleDateString(z ? 'zh-CN' : 'en-GB', { dateStyle: 'medium' })
            : expiry(z, l)
          return (
            <article key={l.id} className={css.row} role="listitem">
              <Cover id={l.cover} />
              <div className={css.name}>
                <strong title={name}>{name}</strong>
                <small>
                  {text(z, l.kind)} · {count}
                  {l.effective ? ' · NSFW' : ''}
                  {l.blocked > 0 && ' · ' + l.blocked + (z ? ' 待确认' : ' pending')}
                </small>
              </div>
              <div className={css.access}>
                <span>{ended ? (z ? '不可恢复' : 'Cannot restore') : text(z, l.download)}</span>
                {l.locked && (
                  <Tooltip label={z ? '密码保护' : 'Password required'}>
                    <span aria-label={z ? '密码保护' : 'Password required'}>
                      <LockSimpleIcon size={15} />
                    </span>
                  </Tooltip>
                )}
              </div>
              <div className={css.phase}>
                <Badge size="sm" tone={statusTones[status]}>
                  {text(z, status)}
                </Badge>
                <small title={deadline || (l.status === 'revoked' ? date : expiry(z, l))}>{date}</small>
              </div>
              <div
                className={css.stats}
                title={[
                  l.created_at && (z ? '创建于 ' : 'Created ') + time(l.created_at),
                  l.last_visit && (z ? '上次访问 ' : 'Last visit ') + time(l.last_visit),
                ]
                  .filter(Boolean)
                  .join('\n')}
              >
                <span>
                  <EyeIcon />
                  <span className={css.metricLabel}>{z ? '访问' : 'Visits'}</span>
                  <bdi>{l.visits}</bdi>
                </span>
                <span>
                  <DownloadSimpleIcon />
                  <span className={css.metricLabel}>{z ? '下载请求' : 'Requests'}</span>
                  <bdi>{l.downloads}</bdi>
                </span>
              </div>
              <div className={css.rowActions}>
                {details && (
                  <Tooltip label={details}>
                    <IconButton
                      aria-label={details}
                      tone={!ratingOnly && restricted ? 'danger' : 'neutral'}
                      onClick={() => inspect(notices)}
                    >
                      {ratingOnly ? (
                        <InfoIcon color="var(--info)" />
                      ) : (
                        <GavelIcon color={restricted ? undefined : 'var(--warning)'} />
                      )}
                    </IconButton>
                  </Tooltip>
                )}
                {active && (
                  <Tooltip label={copyLink}>
                    <IconButton
                      aria-label={copyLink}
                      disabled={!url}
                      onClick={() => url && void copyToClipboard(url)}
                    >
                      <CopyIcon />
                    </IconButton>
                  </Tooltip>
                )}
                {l.status !== 'restricted' && (
                  <Menu
                    label={more}
                    trigger={
                      <IconButton aria-label={more} title={more}>
                        <DotsThreeIcon weight="bold" />
                      </IconButton>
                    }
                  >
                    {active && (
                      <MenuItem
                        icon={<ArrowSquareOutIcon />}
                        label={z ? '查看分享' : 'Open visitor page'}
                        disabled={!url}
                        onClick={() => url && window.open(url, '_blank', 'noopener,noreferrer')}
                      />
                    )}
                    {active && (
                      <MenuItem
                        icon={<QrCodeIcon />}
                        label={copy}
                        onClick={() => show({ link: l, action: 'copy' })}
                      />
                    )}
                    {!ended && <MenuItem label={items} onClick={() => void act(l, 'items')} />}
                    {!ended && !locked && (
                      <MenuItem
                        icon={<PencilSimpleIcon />}
                        label={l.recover_until ? text(z, 'extend') : z ? '编辑分享' : 'Edit link'}
                        onClick={() => share(l, l)}
                      />
                    )}
                    {!history && l.download !== 'view' && (
                      <MenuItem
                        label={z ? '收回下载与信息展示权限' : 'Restrict to private display'}
                        onClick={() => void act(l, 'restrict')}
                      />
                    )}
                    {active && (
                      <MenuItem
                        icon={<PauseIcon />}
                        label={text(z, 'pause')}
                        onClick={() => show({ link: l, action: 'pause' })}
                      />
                    )}
                    {paused && !locked && (
                      <MenuItem
                        icon={<PlayIcon />}
                        label={text(z, 'resume')}
                        onClick={() => void act(l, 'resume')}
                      />
                    )}
                    {!ended && <MenuSeparator />}
                    {active && !locked && (
                      <MenuItem
                        label={text(z, 'rotate')}
                        onClick={() => show({ link: l, action: 'rotate' })}
                      />
                    )}
                    <MenuItem
                      tone="danger"
                      icon={<TrashIcon />}
                      label={text(z, history ? 'forget' : 'revoke')}
                      onClick={() => show({ link: l, action: history ? 'forget' : 'revoke' })}
                    />
                  </Menu>
                )}
              </div>
            </article>
          )
        })}
      </div>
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
            <Copies link={modal.link} title={modal.link.title || text(z, modal.link.kind)} />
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
                  <Cover id={m.image} />
                  <section>{m.name}</section>
                  {!rows?.notices?.length &&
                    !modal.link.notices?.some(n => n.scope === 'share') &&
                    m.blocked &&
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
              <strong>{modal.link.title || text(z, modal.link.kind)}</strong>
              <p>
                {modal.action === 'forget'
                  ? z
                    ? '删除后原链接无法恢复。图库图片、相册和其他分享不受影响。'
                    : 'The original link cannot be restored. Photos, albums and other links will stay intact.'
                  : modal.action === 'pause'
                  ? z
                    ? '暂停后访客将无法访问，可随时恢复原链接。'
                    : 'Visitors lose access until you resume this link.'
                  : z
                    ? '当前链接将永久失效，此操作无法撤销。'
                    : 'The current URL will stop working permanently.'}
              </p>
              {modal.action === 'forget' && modal.link.recover_until && (
                <small>
                  {(z ? '如保留记录，可恢复至 ' : 'Keep this record to recover the link by ') +
                    expiry(z, { ...modal.link, expires: modal.link.recover_until })}
                </small>
              )}
              <div className={css.tools}>
                <Button variant="ghost" onClick={close}>
                  {z ? '取消' : 'Cancel'}
                </Button>
                <Button
                  variant="primary"
                  tone={modal.action === 'pause' ? 'neutral' : 'danger'}
                  disabled={busy}
                  onClick={() => void act(modal.link, modal.action)}
                >
                  {text(z, modal.action)}
                </Button>
              </div>
            </div>
          )}
          {error && <span role="alert">{error}</span>}
        </Dialog>
      )}
    </main>
  )
}
