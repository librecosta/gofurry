import { lazy, Suspense } from 'react'
import { usePublicRefresh } from './visibility'
import { useState, useEffect } from 'react'
import { accountPath } from '@gofurry/account/profile'
import { LockSimpleIcon } from '@phosphor-icons/react/dist/ssr/LockSimple'
import { Avatar } from '../../account/avatar'
import { Button, ButtonLink } from '../ui/actions'
import { Dialog } from '../ui/dialogs'
import { Textarea } from '../ui/fields'
import { SelectField } from '../ui/picker-fields'
import { LoadingRegion } from '../ui/feedback'
import { useToast } from '../ui/toast'
import { s, useCommunity, useRead, useWrite, choices } from './client'

const Composer = lazy(() => import('../support').then(m => ({ default: m.Composer })))

type Product = 'main' | 'start' | 'workspace'
const products: Record<Product, string> = {
  main: 'GoFurry Main',
  start: 'GoFurry Start',
  workspace: 'GoFurry Workspace',
}
const fields: Record<string, string[]> = {
  avatar: ['头像', 'Avatar'],
  name: ['昵称', 'Name'],
  cover: ['封面', 'Cover'],
  bio: ['个人简介', 'Bio'],
  website: ['个人网站', 'Website'],
  behavior: ['其他用户行为', 'Other behavior'],
  review: ['评价', 'Review'],
}
type Restriction = {
  decision: string
  product: Product
  subject: string
  state: 'banned' | 'frozen'
  reason: string
  expires?: string
  review?: string
  appeal?: string
}

export function ReportProfile({
  uid,
  name,
  available,
  close,
}: {
  uid: number
  name: string
  available: string[]
  close: () => void
}) {
  const { zh, t } = useCommunity(),
    toast = useToast()
  const [field, select] = useState(available[0] ?? 'behavior'),
    [category, choose] = useState('inappropriate'),
    [body, set] = useState(''),
    [token] = useState(() => crypto.randomUUID())
  const { run, busy, error } = useWrite()
  const required = category === 'other' || field === 'behavior'
  return (
    <Dialog
      title={t('举报用户', 'Report user')}
      closeLabel={t('关闭', 'Close')}
      description={name + ' · UID ' + uid}
      control={{
        open: true,
        onOpenChange: (v) => {
          if (!v && !busy) close()
        },
      }}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={close}>
            {t('取消', 'Cancel')}
          </Button>
          <Button
            disabled={Array.from(body).length > 500 || (required && !body.trim())}
            loading={busy}
            onClick={() =>
              void run({ action: 'profile_report', uid, field, category, body, token }, () => {
                toast({
                  tone: 'success',
                  title: t('举报已提交，感谢你的反馈。', 'Report submitted. Thank you for your feedback.'),
                })
                close()
              })
            }
          >
            {t('提交举报', 'Submit report')}
          </Button>
        </>
      }
    >
      <div className={s.stack}>
        <SelectField
          label={t('举报内容', 'What are you reporting?')}
          value={field}
          onValueChange={(v) => select(v ?? 'behavior')}
          options={choices(fields, zh).filter((o) => available.includes(o.value))}
        />
        <SelectField
          label={t('举报原因', 'Reason')}
          value={category}
          onValueChange={(v) => choose(v ?? 'other')}
          options={choices(
            {
              inappropriate: ['不适宜公开展示的内容', 'Inappropriate content'],
              harassment: ['骚扰或攻击', 'Harassment'],
              spam: ['垃圾信息或广告', 'Spam or advertising'],
              danger: ['欺诈或危险链接', 'Fraud or dangerous links'],
              impersonation: ['冒充身份', 'Impersonation'],
              privacy: ['隐私或侵权', 'Privacy or rights violation'],
              other: ['其他', 'Other'],
            },
            zh,
          )}
        />
        <Textarea
          label={required ? t('补充说明', 'Details') : t('补充说明（选填）', 'Details (optional)')}
          value={body}
          onChange={(e) => set(e.target.value)}
          rows={4}
        />
        <small>{Array.from(body).length} / 500</small>
        {error}
      </div>
    </Dialog>
  )
}

export function ReviewLock({ kind }: { kind: 'review' | 'account' }) {
  const { t } = useCommunity()
  return (
    <div className={s.restricted}>
      {kind === 'account' ? <Avatar size={32} /> : null}
      <LockSimpleIcon size={18} aria-hidden />
      {kind === 'account'
        ? t('该用户已被封禁', 'This account has been banned.')
        : t('该评价已被封禁', 'This review has been restricted.')}
    </div>
  )
}

export function ServiceLink({ review }: { review?: string } = {}) {
  const { t, locale } = useCommunity()
  return (
    <ButtonLink
      variant="secondary"
      size="compact"
      href={accountPath(locale, 'security') + (review ? '#service-' + review : '')}
    >
      {review ? t('详情与申诉', 'Details and appeals') : t('查看账号状态', 'View service status')}
    </ButtonLink>
  )
}

function RestrictionRow({ item, label }: { item: Restriction; label: string }) {
  const { t, locale } = useCommunity()
  const [open, show] = useState(false),
    [busy, setBusy] = useState(false)
  const { session } = useCommunity()
  const frozen = item.state === 'frozen'
  const action = frozen ? t('申请解冻', 'Request unfreeze') : t('提交申诉', 'Appeal')
  const anchor = 'service-' + (item.review ?? (item.subject === 'product' ? item.product : item.subject))
  useEffect(() => {
    if (location.hash === '#' + anchor) document.getElementById(anchor)?.scrollIntoView({ block: 'center' })
  }, [anchor])
  return (
    <div id={anchor} className={s.entry}>
      <div className={s.spread}>
        <strong>{label}</strong>
        <span>{frozen ? t('已冻结', 'Frozen') : t('已封禁', 'Banned')}</span>
      </div>
      <p>{item.reason}</p>
      <div className={s.line}>
        <small>
          {item.expires
            ? t('恢复时间 ', 'Restores ') + new Date(item.expires).toLocaleString(locale)
            : frozen
              ? t('需人工解冻', 'Manual release required')
              : t('永久', 'Permanent')}
        </small>
        {item.review && (
          <ButtonLink
            variant="ghost"
            size="compact"
            href={accountPath(locale, 'reviews') + '?review=' + item.review}
          >
            {t('查看评价', 'View review')}
          </ButtonLink>
        )}
        {item.appeal ? (
          <ButtonLink variant="secondary" size="compact" href={accountPath(locale, 'tickets', item.appeal)}>
            {t('查看工单', 'View ticket')}
          </ButtonLink>
        ) : (
          <Button size="compact" variant="secondary" onClick={() => show(true)}>
            {action}
          </Button>
        )}
      </div>
      {open && session && (
        <Dialog
          title={action}
          description={label + ' · ' + item.reason}
          closeLabel={t('关闭', 'Close')}
          control={{
            open,
            onOpenChange: (v) => {
              if (!busy) show(v)
            },
          }}
        >
          <Suspense fallback={<LoadingRegion label={t('加载中', 'Loading')} />}>
            <Composer auth={{ session }} appeal={Number(item.decision)} onBusy={setBusy} />
          </Suspense>
        </Dialog>
      )}
    </div>
  )
}

export function Services({ profile = false }: { profile?: boolean }) {
  const { session, t, zh } = useCommunity()
  const { data, error, reload } = useRead<{ restrictions: Restriction[] }>(
    session ? { action: 'services' } : null,
  )
  usePublicRefresh(() => {
    if (!document.querySelector('[role="dialog"]')) reload()
  })
  if (error)
    return (
      <Button variant="ghost" onClick={reload}>
        {t('重新加载服务状态', 'Retry service status')}
      </Button>
    )
  if (!data) return profile ? null : <LoadingRegion label={t('服务状态', 'Service status')} />
  const rest = data.restrictions
  if (profile) {
    if (rest.some((r) => r.subject === 'product' && r.product === 'main'))
      return (
        <div className={s.line}>
          {t(
            'Main 服务受限，仍可撤回已公开的资料。',
            'Main is restricted. You can still remove public information.',
          )}{' '}
          <ServiceLink />
        </div>
      )
    const hidden = rest.filter((r) => r.subject !== 'review' && r.subject !== 'product')
    return hidden.length ? (
      <div className={s.line}>
        {hidden.map((r) => fields[r.subject]?.[zh ? 0 : 1]).join(' · ')}{' '}
        {t('已被封禁，可更换内容或申诉。', 'Restricted. Replace the content or appeal.')} <ServiceLink />
      </div>
    ) : null
  }
  return (
    <section className={s.stack}>
      <h3>{t('服务状态', 'Service status')}</h3>
      {(Object.keys(products) as Product[]).map((k) => {
        const item = rest.find((r) => r.subject === 'product' && r.product === k)
        return item ? (
          <RestrictionRow key={item.decision} item={item} label={products[k]} />
        ) : (
          <div key={k} className={s.spread}>
            {products[k]}
            <small>{t('正常', 'Active')}</small>
          </div>
        )
      })}
      {rest
        .filter((r) => r.subject !== 'product')
        .map((r) => (
          <RestrictionRow
            key={r.decision}
            item={r}
            label={fields[r.subject]?.[zh ? 0 : 1] ?? products[r.product]}
          />
        ))}
    </section>
  )
}
