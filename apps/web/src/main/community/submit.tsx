import { accountPath } from '@gofurry/account/profile'
import { useProfileRefresh, visibilityChanged } from './visibility'
import { TargetPicker } from './target'
import { ReturnToHub } from '../support-navigation'
import { ErrorState, LoadingRegion } from '../ui/feedback'
import { useState } from 'react'
import { useLocation } from '@tanstack/react-router'
import { Button, ButtonLink } from '../ui/actions'
import { Checkbox } from '../ui/choices'
import { SelectField } from '../ui/picker-fields'
import { TextField, Textarea } from '../ui/fields'
import {
  choices,
  kinds,
  Login,
  s,
  targetURL,
  useCommunity,
  useRead,
  useWrite,
  type Settings,
  type Target,
  type Kind,
} from './client'

type Type = keyof typeof kinds
const corrections = {
  description: ['名称或简介', 'Name or description'],
  taxonomy: ['分类或标签', 'Categories or tags'],
  rating: ['内容分级', 'Content rating'],
  other: ['其他', 'Other'],
}
const siteFields = { url: ['网站地址', 'Site URL'], status: ['运营状态', 'Operating status'] }
const gameFields = {
  characters: ['角色与物种', 'Characters and species'],
  release: ['发行信息', 'Release information'],
  media: ['媒体素材', 'Media'],
}
export function Submit() {
  const { t, session, mode } = useCommunity()
  const params = new URLSearchParams(useLocation().searchStr)
  const initial = params.get('kind') ?? ''
  const type = Object.hasOwn(kinds, initial) ? (initial as Type) : 'site'
  const { data: current, previous, error, reload } = useRead<Settings>(session ? { action: 'settings' } : null)
  const formKey = JSON.stringify([mode, session, type, params.get('target')])
  const [draft, setDraft] = useState<{ key: string; credit: boolean }>()
  // A cross-tab change can initialize a pristine form, never change attribution mid-draft.
  const started = draft?.key === formKey ? draft : undefined
  useProfileRefresh(() => { if (!started) reload() })
  const data = started ?? current ?? previous
  return (
    <section className={s.page} data-guest={!session || undefined} onInput={() => {
      if (data && !started) setDraft({ key: formKey, credit: data.credit })
    }}>
      <header className={s.pageHeader}>
        <h1>{t('内容投稿', 'Submit content')}</h1>
        <ReturnToHub />
      </header>
      {!session ? (
        <div className={s.login}><Login /></div>
      ) : error && !started ? (
        <ErrorState title={error} />
      ) : (
        data ? (
          <Form
            key={formKey}
            initial={type}
            original={params.get('target') ?? ''}
            preference={data.credit}
          />
        ) : <LoadingRegion label={t('加载中', 'Loading')} />
      )}
    </section>
  )
}
function Form({ initial, original, preference }: { initial: Type; original: string; preference: boolean }) {
  const { t, zh } = useCommunity()
  const [type, choose] = useState(initial)
  const [credit, setCredit] = useState<boolean>()
  return (
    <>
      <SelectField
        label={t('投稿类型', 'Submission type')}
        value={type}
        options={choices(kinds, zh)}
        onValueChange={(v) => {
          if (v) choose(v as Type)
        }}
      />
      <Proposal
        key={type}
        type={type}
        original={type === initial ? original : ''}
        credit={credit ?? preference}
        setCredit={setCredit}
      />
    </>
  )
}
function Proposal({
  type,
  original,
  credit,
  setCredit,
}: {
  type: Type
  original: string
  credit: boolean
  setCredit: (v: boolean) => void
}) {
  const { zh, t, root, locale } = useCommunity()
  const kind: Kind = type.startsWith('game') ? 'game' : 'site'
  const game = kind === 'game',
    fix = kind !== type
  const [target, select] = useState('')
  const [category, classify] = useState('')
  const [rating, rate] = useState('')
  const [identifier, change] = useState('')
  const [name, rename] = useState('')
  const [reference, refer] = useState('')
  const [body, write] = useState('')
  const [existing, setExisting] = useState<{ id?: string; duplicate?: Target }>()
  const { run, busy, error: failure } = useWrite()
  const [last, request] = useState({ intent: '', key: '' })
  const size = Array.from(body).length
  function submit() {
    const payload = {
      action: 'submit',
      kind: type,
      identifier: identifier.trim(),
      name,
      body,
      credit,
      rating,
      reference: reference.trim(),
      category,
      target,
    }
    const intent = JSON.stringify(payload)
    const key = last.intent === intent ? last.key : crypto.randomUUID()
    request({ intent, key })
    void run<{ id: string; existing?: boolean; duplicate?: Target }>({ ...payload, token: key }, (r) => {
      if (r.existing || r.duplicate) {
        setExisting(r)
      } else {
        visibilityChanged()
        location.assign(accountPath(locale, 'tickets', r.id))
      }
    })
  }
  return (
    <div className={s.stack}>
      {fix ? (
        <>
          <TargetPicker kind={kind} original={original} select={select} />
          <SelectField
            label={t('修正类别', 'Correction type')}
            value={category}
            onValueChange={(v) => classify(v ?? '')}
            options={choices({ ...corrections, ...(game ? gameFields : siteFields) }, zh)}
          />
          <TextField
            label={t('参考链接（选填）', 'Reference link (optional)')}
            value={reference}
            onChange={(e) => refer(e.target.value)}
            maxLength={2048}
          />
        </>
      ) : (
        <>
          <TextField
            required
            label={game ? t('Steam 商店链接或 AppID', 'Steam store URL or AppID') : t('网站地址', 'Site URL')}
            maxLength={2048}
            value={identifier}
            onChange={(e) => {
              change(e.target.value)
              setExisting(undefined)
            }}
          />
          {!game && (
            <TextField
              label={t('网站名称（选填）', 'Site name (optional)')}
              value={name}
              onChange={(e) => rename(e.target.value)}
              maxLength={150}
            />
          )}
          <SelectField
            label={t('内容分级', 'Content rating')}
            options={choices(
              { sfw: ['SFW', 'SFW'], nsfw: ['NSFW', 'NSFW'], unknown: ['不确定', 'Unsure'] },
              zh,
            )}
            value={rating}
            onValueChange={(v) => rate(v ?? '')}
          />
        </>
      )}
      <Textarea
        required
        rows={6}
        label={
          fix
            ? t('问题及修正建议', 'Problem and suggested correction')
            : t('推荐理由及补充说明', 'Why do you recommend it?')
        }
        value={body}
        description={size + ' / 2000'}
        onChange={(e) => write(e.target.value)}
        placeholder={
          type === 'site'
            ? t(
                '简单介绍这个网站的用途，以及它与兽人文化的关系。',
                'Describe the site and its connection to furry culture.',
              )
            : undefined
        }
      />
      <Checkbox
        checked={credit}
        onCheckedChange={setCredit}
        label={t('公开显示我的贡献者身份', 'Show my contributor identity publicly')}
      />
      <small>
        {t(
          '投稿被采纳后，你的头像和名称可能出现在相关内容详情及个人公开页中。',
          'If accepted, your avatar and name may appear on related pages and your public profile.',
        )}
      </small>
      {existing?.duplicate && (
        <div className={s.line} role="status">
          {t('已收录', 'Already listed')}
          <a href={targetURL(existing.duplicate, locale)}>{existing.duplicate.name}</a>
          <a href={root + '/submit?kind=' + kind + '_fix&target=' + existing.duplicate.id}>
            {t('建议纠错', 'Suggest a correction')}
          </a>
        </div>
      )}
      {existing?.id && (
        <ButtonLink variant="secondary" href={accountPath(locale, 'tickets', existing.id)}>
          {t('你已投稿，查看并补充原工单', 'Already submitted. Add information to your ticket.')}
        </ButtonLink>
      )}
      {failure}
      <div>
        <Button
          onClick={submit}
          loading={busy}
          disabled={
            !body.trim() || size > 2000 || (fix ? !target || !category : !identifier.trim() || !rating)
          }
        >
          {t('提交投稿', 'Submit')}
        </Button>
      </div>
    </div>
  )
}
