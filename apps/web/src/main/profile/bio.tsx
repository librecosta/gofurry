import { useRef, useState } from 'react'
import { write } from '../../account/client'
import { useCommunity } from '../community/client'
import { Textarea } from '../ui/fields'
import { Button } from '../ui/actions'
import { LoadingRegion } from '../ui/feedback'
import { useToast } from '../ui/toast'
import { bioText, useDetails, type Presentation } from './details'
import s from './profile.module.scss'

export function BioRow() {
  const { t } = useCommunity()
  const { data, busy, error, failed, reload, save, clear } = useDetails()
  const [draft, set] = useState<string>()
  const [composing, ime] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const toast = useToast()
  const value = data?.bio ?? ''
  const label = t('个人简介', 'Bio')
  const { text, count, invalid, lines } = bioText(draft ?? '')
  const problem = invalid
    ? t('请移除不可见控制字符。', 'Remove invisible control characters.')
    : lines > 5
      ? t('最多 5 行。', 'Use up to 5 lines.')
      : count > 200
        ? t('最多 200 个字符。', 'Use up to 200 characters.')
        : undefined
  function finish() {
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
          <Textarea
            label={t('编辑简介', 'Edit bio')}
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
          <div className={s.actions}>
            <span>{count} / 200</span>
            <Button variant="secondary" size="compact" disabled={busy} onClick={finish}>
              {t('取消', 'Cancel')}
            </Button>
            <Button
              size="compact"
              loading={busy}
              disabled={busy || composing || !!problem || text === value}
              onClick={async () => {
                if (
                  await save((tag, signal) =>
                    write<Presentation>(tag, 'me/profile', 'PATCH', { bio: text }, signal),
                  )
                ) {
                  finish()
                  toast({ title: t('简介已保存', 'Bio saved'), tone: 'success' })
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
          {value ? <bdi className={s.bio}>{value}</bdi> : <small>{t('尚未填写', 'Not set')}</small>}
          <Button
            ref={trigger}
            aria-label={t('编辑简介', 'Edit bio')}
            size="compact"
            variant="secondary"
            onClick={() => set(value)}
          >
            {t('编辑', 'Edit')}
          </Button>
        </>
      )}
    </div>
  )
}
