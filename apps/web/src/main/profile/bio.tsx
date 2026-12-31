import { useRef, useState } from 'react'
import { write } from '../../account/client'
import { useCommunity } from '../community/client'
import { externalURL } from '../../external-url'
import { TextField, Textarea } from '../ui/fields'
import { Button } from '../ui/actions'
import { LoadingRegion } from '../ui/feedback'
import { useToast } from '../ui/toast'
import { bioText, useDetails, type Presentation } from './details'
import s from './profile.module.scss'

function websiteURL(value: string) {
  if (/[\p{Cc}\p{Cf}]/u.test(value)) return null
  const raw = value.trim()
  if (!raw) return ''
  const address = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw
  const url = externalURL(address)
  if (!url || url.port === '0' || url.href.length > 2048 || /%(?![\da-f]{2})/i.test(raw)) return null
  if (
    !url.hostname.startsWith('[') &&
    (!url.hostname.includes('.') ||
      url.hostname.split('.').some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))
  )
    return null
  return address
}

export function ProfileFields() {
  const details = useDetails()
  const [editing, edit] = useState<string>()
  return (
    <>
      <ProfileField field="bio" details={details} editing={editing} edit={edit} />
      <ProfileField field="website" details={details} editing={editing} edit={edit} />
    </>
  )
}

function ProfileField({
  field,
  details,
  editing,
  edit,
}: {
  editing?: string
  edit: (key?: string) => void
  field: 'website' | 'bio'
  details: ReturnType<typeof useDetails>
}) {
  const { t } = useCommunity()
  const { data, busy, error, failed, reload, save, clear } = details
  const website = field === 'website'
  const [draft, set] = useState<string>()
  const [composing, ime] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const toast = useToast()
  const hidden = website ? data?.website_hidden : data?.bio_hidden
  const value = data?.[field] ?? ''
  const editLabel = website ? t('编辑个人网站', 'Edit website') : t('编辑简介', 'Edit bio')
  const label = website ? t('个人网站', 'Website') : t('个人简介', 'Bio')
  const { text: normalized, count, invalid, lines } = bioText(draft ?? '')
  const text = website ? websiteURL(draft ?? '') : normalized
  const problem = website
    ? text === null
      ? t('请输入有效的 HTTP 或 HTTPS 网站地址。', 'Use a valid HTTP or HTTPS website address.')
      : undefined
    : invalid
      ? t('请移除不可见控制字符。', 'Remove invisible control characters.')
      : lines > 5
        ? t('最多 5 行。', 'Use up to 5 lines.')
        : count > 200
          ? t('最多 200 个字符。', 'Use up to 200 characters.')
          : undefined
  function finish() {
    edit()
    set(undefined)
    ime(false)
    clear()
    requestAnimationFrame(() => trigger.current?.focus())
  }
  return (
    <div>
      <span>{label}</span>
      {draft !== undefined ? (
        <div className={s.bioEdit}>
          {website ? (
            <TextField
              label={editLabel}
              hideLabel
              value={draft}
              autoFocus
              readOnly={busy}
              placeholder="https://example.com"
              autoCapitalize="none"
              spellCheck={false}
              inputMode="url"
              onCompositionStart={() => ime(true)}
              onCompositionEnd={() => ime(false)}
              onChange={(e) => {
                set(e.currentTarget.value)
                clear()
              }}
              error={(!composing && problem) || error || undefined}
            />
          ) : (
            <Textarea
              label={editLabel}
              rows={5}
              value={draft}
              autoFocus
              readOnly={busy}
              onCompositionStart={() => ime(true)}
              onCompositionEnd={() => ime(false)}
              onChange={(e) => {
                set(e.currentTarget.value)
                clear()
              }}
              error={(!composing && problem) || error || undefined}
            />
          )}
          <div className={s.actions}>
            {!website && <span>{count} / 200</span>}
            <Button variant="secondary" size="compact" disabled={busy} onClick={finish}>
              {t('取消', 'Cancel')}
            </Button>
            <Button
              size="compact"
              loading={busy}
              disabled={busy || composing || !!problem || (!hidden && text === value)}
              onClick={async () => {
                if (
                  await save((tag, signal) =>
                    write<Presentation>(tag, 'me/profile', 'PATCH', { [field]: text }, signal),
                  )
                ) {
                  finish()
                  toast({
                    title: website ? t('网站已保存', 'Website saved') : t('简介已保存', 'Bio saved'),
                    tone: 'success',
                  })
                }
              }}
            >
              {t('保存', 'Save')}
            </Button>
          </div>
        </div>
      ) : failed ? (
        <Button size="compact" variant="secondary" onClick={reload}>
          {t('重试', 'Retry')}
        </Button>
      ) : !data ? (
        <LoadingRegion label={t('加载中', 'Loading')} />
      ) : (
        <>
          {hidden ? (
            <small>{t('已限制，可更换或清空', 'Restricted. Replace or clear.')}</small>
          ) : value ? (
            <bdi className={s.bio}>{value}</bdi>
          ) : (
            <small>{t('尚未填写', 'Not set')}</small>
          )}
          <Button
            ref={trigger}
            aria-label={editLabel}
            size="compact"
            variant="secondary"
            disabled={!!editing}
            onClick={() => {
              edit(field)
              set(value)
            }}
          >
            {t('编辑', 'Edit')}
          </Button>
        </>
      )}
    </div>
  )
}
