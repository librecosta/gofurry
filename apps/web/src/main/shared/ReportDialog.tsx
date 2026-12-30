import { accountPath, guestTicketPath } from '@gofurry/account/profile'
import { useState } from 'react'
import { request, type Self } from '@gofurry/account/client'
import { Button, ButtonLink } from '../ui/actions'
import { Dialog } from '../ui/dialogs'
import { Textarea } from '../ui/fields'
import { SelectField } from '../ui/picker-fields'
import { ask, credential, remember, explain, reportReasons } from '../support-client'
import css from '../Shared.module.scss'

export function ReportDialog({
  target,
  z,
  image,
  close,
}: {
  target: string
  z: boolean
  image: boolean
  close: () => void
}) {
  const [reason, choose] = useState(''),
    [body, edit] = useState('')
  const [busy, wait] = useState(false),
    [error, fail] = useState('')
  const [key] = useState(credential),
    [token, renew] = useState(() => crypto.randomUUID())
  const [receipt, finish] = useState<{ id: string; number: number; guest?: string; existing?: boolean }>()
  const title = image ? (z ? '举报此图片' : 'Report this image') : z ? '举报分享' : 'Report link'
  const options = Object.entries(reportReasons).map(([value, pair]) => ({ value, label: pair[z ? 0 : 1] }))
  async function submit() {
    if (busy || !reason) return
    wait(true)
    fail('')
    try {
      const me = await request<Self>('me', { referrerPolicy: 'no-referrer' })
      const guest = me.authenticated ? undefined : key
      const result = await ask<{ id: string; number: number; existing?: boolean }>(
        me.authenticated ? { session: me.session_tag } : { guest },
        {
          action: 'create',
          kind: 'report',
          token,
          target,
          category: reason,
          title: title + ' · ' + options.find(o => o.value === reason)?.label,
          body: body.trim(),
        },
      )
      if (guest) remember(result.id, guest)
      finish({ ...result, guest })
    } catch (e) {
      fail(
        e instanceof Error && ['support_invalid', 'support_missing'].includes(e.message)
          ? z
            ? '访问凭据已失效，请刷新分享后重试。'
            : 'Access has changed. Reload this link and try again.'
          : explain(e, z ? 0 : 1),
      )
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog
      title={title}
      closeLabel={z ? '关闭' : 'Close'}
      control={{
        open: true,
        onOpenChange: v => {
          if (!v && !busy) close()
        },
      }}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={close}>
            {receipt ? (z ? '完成' : 'Done') : z ? '取消' : 'Cancel'}
          </Button>
          {!receipt && (
            <Button disabled={busy || !reason} onClick={() => void submit()}>
              {z ? '提交举报' : 'Submit report'}
            </Button>
          )}
        </>
      }
    >
      <div className={css.form}>
        {receipt ? (
          <div role="status">
            <p>
              {receipt.existing
                ? z
                  ? '已关联已有举报'
                  : 'Already reported'
                : z
                  ? '举报已提交'
                  : 'Report submitted'}{' '}
              #{receipt.number}
            </p>
            {receipt.guest && (
              <>
                <p>
                  {z
                    ? '请保存工单链接和私密查询码，持有两者即可查看工单。'
                    : 'Save the ticket link and private code. Anyone with both can read the ticket.'}
                </p>
                <code>{receipt.guest}</code>
              </>
            )}
            <p>
              <ButtonLink variant="secondary" size="compact" rel="noreferrer"
                href={receipt.guest ? guestTicketPath(z ? 'zh' : 'en', receipt.id) : accountPath(z ? 'zh' : 'en', 'tickets', receipt.id)}>
                {z ? '查看工单' : 'View ticket'}
              </ButtonLink>
            </p>
          </div>
        ) : (
          <>
            <SelectField
              label={z ? '举报原因' : 'Reason'}
              value={reason}
              disabled={busy}
              onValueChange={v => {
                choose(v || '')
                renew(crypto.randomUUID())
              }}
              options={[{ value: '', label: z ? '请选择' : 'Choose a reason' }, ...options]}
            />
            <Textarea
              rows={4}
              maxLength={5000}
              label={
                reason === 'rights'
                  ? z
                    ? '权利依据或来源'
                    : 'Rights or source information'
                  : z
                    ? '补充说明（选填）'
                    : 'Additional details (optional)'
              }
              disabled={busy}
              value={body}
              onChange={e => {
                edit(e.target.value)
                renew(crypto.randomUUID())
              }}
            />
            <small>
              {z
                ? '无需下载或重新上传被举报图片。请勿填写密码或私密链接。'
                : 'Do not download or re-upload reported images. Omit passwords and private links.'}
            </small>
            {error && <span role="alert">{error}</span>}
          </>
        )}
      </div>
    </Dialog>
  )
}
