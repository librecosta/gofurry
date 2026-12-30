import { accountPath } from '@gofurry/account/profile'
import { useState } from 'react'
import { write } from '@gofurry/account/client'
import { Button } from '../../ui/actions/Actions'
import { Dialog } from '../../ui/floating/Dialog'
import { Textarea } from '../../ui/fields/Textarea'
import css from './Collections.module.scss'

const scopes = {
  share: ['此分享暂停访问', 'Access to this link suspended'],
  content: ['图片限制传播', 'Image distribution restricted'],
  rating: ['图片分级纠正', 'Image rating corrected'],
  freeze: ['禁止新增或扩大分享', 'New or expanded links restricted'],
  suspend: ['暂停账号所有分享', 'All link access suspended'],
}
export type Notice = {
  id: string
  scope: keyof typeof scopes
  reason: string
  created: string
  until?: string
  adult?: boolean
  appeal?: string
}
export function Decisions({
  notices,
  tag,
  z,
  close,
}: {
  notices: Notice[]
  tag: string
  z: boolean
  close: () => void
}) {
  const [current, select] = useState(notices[0])
  const [body, edit] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const [token, renew] = useState(() => crypto.randomUUID())
  const name = (n: Notice) =>
    scopes[n.scope][z ? 0 : 1] + (n.scope === 'rating' ? (n.adult ? ' · NSFW' : ' · SFW') : '')
  const time = (v: string) => new Date(v).toLocaleString(z ? 'zh-CN' : 'en-GB')
  async function submit() {
    if (busy || !body.trim()) return
    wait(true)
    fail('')
    try {
      const r = await write<{ id: string }>(tag, 'support', 'POST', {
        action: 'create',
        kind: 'appeal',
        token,
        decision: current.id,
        title: (z ? '申诉 · ' : 'Appeal · ') + name(current),
        body: body.trim(),
      })
      select({ ...current, appeal: r.id })
    } catch (e) {
      fail(
        e instanceof Error && e.message === 'support_daily'
          ? z
            ? '今日申诉已达上限。'
            : 'Daily appeal limit reached.'
          : z
            ? '处置状态可能已变更，请刷新重试。'
            : 'Check the current decision and try again.',
      )
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog
      open
      title={z ? '平台处置' : 'Platform decision'}
      closeLabel={z ? '关闭' : 'Close'}
      onOpenChange={v => {
        if (!v && !busy) close()
      }}
    >
      <div className={css.form}>
        {notices.length > 1 &&
          notices.map((n, i) => (
            <Button
              key={n.id}
              variant="ghost"
              disabled={busy || current.id === n.id}
              onClick={() => {
                select(n)
                edit('')
                renew(crypto.randomUUID())
                fail('')
              }}
            >
              {i + 1} · {name(n)}
            </Button>
          ))}
        <strong>{name(current)}</strong>
        <p>{current.reason}</p>
        <small>
          {time(current.created)} – {current.until ? time(current.until) : z ? '无固定期限' : 'Until lifted'}
        </small>
        {current.appeal ? (
          <a href={accountPath(z ? 'zh' : 'en', 'tickets', current.appeal)}>
            {z ? '查看申诉工单' : 'View appeal'}
          </a>
        ) : (
          <>
            <Textarea
              rows={4}
              label={z ? '申诉原因及补充说明' : 'Reason for appeal and additional details'}
              maxLength={5000}
              value={body}
              disabled={busy}
              onChange={e => {
                edit(e.target.value)
                renew(crypto.randomUUID())
              }}
            />
            {error && <p role="alert">{error}</p>}
            <Button disabled={busy || !body.trim()} onClick={() => void submit()}>
              {z ? '提交申诉' : 'Submit appeal'}
            </Button>
          </>
        )}
      </div>
    </Dialog>
  )
}
