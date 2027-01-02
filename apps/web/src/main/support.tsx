import { useContext, useEffect, useRef, useState } from 'react'
import { accountPath, guestTicketPath } from '../account/profile'
import { useListLocation, useTicketOrigin } from './account/location'
import { createLink, Link, useLocation, useNavigate } from '@tanstack/react-router'
import { CurrentAccount, signIn } from '../account/current'
import { Publisher } from '@gofurry/account/notifications'
import { useCopy } from '../use-copy'
import { usePreferences } from '../preferences'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { Button, ButtonLink } from './ui/actions'
import { Status } from './ui/data-display'
import type { FeedbackTone } from './ui/feedback'
import { ConfirmDialog } from './ui/dialogs'
import { ImagePicker, MessageImages, useScreenshots } from './support-images'
import { AccountPages, ReturnToHub } from './support-navigation'
import { EmptyState, ErrorState, LoadingRegion, Spinner } from './ui/feedback'
import { TextField, Textarea, SearchField } from './ui/fields'
import { SelectField } from './ui/picker-fields'
import {
  ask,
  categories,
  ticketLabel,
  states,
  credential,
  explain,
  fromPage,
  privateKey,
  remember,
  type Ticket,
  type Outcome,
  type Auth,
  type Detail,
  type Page,
} from './support-client'
import styles from './support.module.scss'

const BackLink = createLink(ButtonLink)

type Mode = 'new' | 'detail'
function useLabels() {
  const { locale } = usePreferences()
  const i = locale === 'zh' ? 0 : 1
  const home = (i ? '' : '/zh') + '/support'
  const list = accountPath(locale, 'tickets')
  const date = (value: string) =>
    new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
  const options = (choices: Record<string, string[]>) =>
    Object.entries(choices).map(([value, n]) => ({ value, label: n[i]! }))
  return {
    home,
    list,
    i,
    locale,
    options,
    date,
    feedback: i ? 'Help & feedback' : '帮助与反馈',
    mine: i ? 'My tickets' : '我的工单',
  }
}

export function Support({ mode, id = '' }: { mode: Mode; id?: string }) {
  const { entry } = useContext(CurrentAccount)!
  const { home, list, i, feedback, mine } = useLabels()
  const session = entry.session
  return (
    <section className={styles.page} data-feedback={mode === 'new' || undefined}>
      <header className={styles.header}>
        <h1>{mode === 'new' ? feedback : i ? 'Ticket details' : '工单详情'}</h1>
        {mode !== 'detail' ? (
          <ReturnToHub />
        ) : (
          !entry.checking && (
            <BackLink variant="ghost" size="compact" to={session ? list : home}>
              <ArrowLeftIcon size={16} aria-hidden />
              {session ? mine : feedback}
            </BackLink>
          )
        )}
      </header>
      {entry.checking ? (
        <LoadingRegion label={i ? 'Loading' : '加载中'} />
      ) : entry.retry || entry.recovery ? (
        <Button onClick={entry.onSignIn}>{i ? 'Check account' : '检查账户状态'}</Button>
      ) : (
        <Content key={[session, id, mode].join('/')} session={session} mode={mode} id={id} />
      )}
    </section>
  )
}

function Content({ session, mode, id }: { session?: string; mode: Mode; id: string }) {
  const { i } = useLabels()
  const [code, setCode] = useState('')
  const [enterCode, prompt] = useState(false)
  const [guest, setGuest] = useState(() => {
    if (mode === 'new' && !session) return credential()
    if (mode === 'detail' && !session) {
      try {
        return sessionStorage.getItem(privateKey(id)) || ''
      } catch {
        return ''
      }
    }
    return ''
  })
  const auth = guest ? { guest } : { session }
  if (mode === 'new') return <Composer auth={auth} />
  if (!guest && (!session || enterCode))
    return (
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault()
          setGuest(code.trim())
          prompt(false)
        }}
      >
        <TextField
          type="password"
          autoComplete="off"
          label={i ? 'Private ticket code' : '游客私密查询码'}
          value={code}
          required
          onChange={(e) => setCode(e.target.value)}
        />
        <div className={styles.line}>
          <Button type="submit">{i ? 'View ticket' : '查看工单'}</Button>
          {session ? (
            <Button variant="ghost" onClick={() => prompt(false)}>
              {i ? 'Back' : '返回'}
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => signIn()}>
              {i ? 'Sign in' : '登录后查看'}
            </Button>
          )}
        </div>
      </form>
    )
  return (
    <Thread
      key={guest}
      auth={auth}
      id={id}
      reset={() => {
        setGuest('')
        setCode('')
        prompt(true)
      }}
    />
  )
}

function useView<T>(auth: Auth, criteria: object) {
  const query = JSON.stringify(criteria)
  const { session, guest } = auth
  const [version, refresh] = useState(0)
  const [result, setResult] = useState<{ query: string; data?: T; error?: unknown }>()
  useEffect(() => {
    const controller = new AbortController()
    ask<T>({ session, guest }, { action: 'view', ...JSON.parse(query) }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ query, data })
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ query, error })
      })
    return () => controller.abort()
  }, [query, session, guest, version])
  const current = query === result?.query ? result : undefined
  return {
    data: current?.data,
    previous: !current ? result?.data : undefined,
    error: current?.error,
    reload: () => refresh((v) => v + 1),
  }
}
function Pager({ page, more, go }: { page: number; more: boolean; go: (n: number) => void }) {
  const { i } = useLabels()
  return page > 1 || more ? (
    <div className={styles.pager}>
      <Button variant="ghost" size="compact" disabled={page === 1} onClick={() => go(page - 1)}>
        {i ? 'Previous' : '上一页'}
      </Button>
      {page}
      <Button variant="ghost" size="compact" disabled={!more} onClick={() => go(page + 1)}>
        {i ? 'Next' : '下一页'}
      </Button>
    </div>
  ) : null
}
function Load({ error, reload }: { error: unknown; reload: () => void }) {
  const { i } = useLabels()
  return error ? (
    <ErrorState title={explain(error, i)} action={
      <Button variant="secondary" onClick={reload}>{i ? 'Retry' : '重试'}</Button>
    } />
  ) : (
    <LoadingRegion label={i ? 'Loading' : '加载中'} />
  )
}
const decisions = {
  accepted: ['已采纳', 'Accepted'],
  rejected: ['未采纳', 'Declined'],
  duplicate: ['重复投稿', 'Duplicate'],
  withdrawn: ['已撤回', 'Withdrawn'],
  revoked: ['贡献已撤销', 'Credit revoked'],
}
const statusLabels = { ...states, ...decisions }
const tones: Record<Ticket['status'] | Exclude<Outcome, 'pending'>, FeedbackTone> = {
  open: 'info', in_progress: 'info', waiting: 'warning', resolved: 'success',
  closed: 'neutral', cancelled: 'neutral', accepted: 'success', rejected: 'danger',
  duplicate: 'neutral', withdrawn: 'neutral', revoked: 'neutral',
}
function TicketHeading({ ticket, outcome = ticket.outcome }: { ticket: Ticket; outcome?: Outcome }) {
  const { i } = useLabels()
  const state = outcome && outcome !== 'pending' ? outcome : ticket.status
  return (
    <div className={styles.heading}>
      <strong>
        {ticket.unread && <span role="img" aria-label={i ? 'Unread reply' : '未读回复'} className={styles.unread} />}
        {ticket.title}
      </strong>
      <Status tone={tones[state]}>{statusLabels[state][i]}</Status>
    </div>
  )
}

export function AccountTickets({ id }: { id?: string }) {
  const { entry } = useContext(CurrentAccount)!
  const session = entry.session!
  return (
    <div className={styles.embedded}>
      {id ? <Thread key={id} auth={{ session }} id={id} /> : <Tickets session={session} />}
    </div>
  )
}

function Tickets({ session }: { session: string }) {
  const { list, i, date, options } = useLabels()
  const uid = useContext(CurrentAccount)?.entry.profile?.uid
  const origin = useTicketOrigin(uid)
  const { page, index, query, go, change } = useListLocation('tickets')
  const status = String(query.status ?? 'all')
  const location = useLocation()
  const navigate = useNavigate()
  const prior = (location.state as { ticketSearch?: { uid: number; q: string } }).ticketSearch
  const q = prior && prior.uid === uid && typeof prior.q === 'string' ? prior.q : ''
  const [term, setTerm] = useState(q)
  useEffect(() => setTerm(q), [q, location.state.__TSR_key])
  function search(value: string) {
    void navigate({
      to: '.',
      search: { ...query, page: undefined },
      state: state => ({ ...state, ticketSearch: { uid, q: value } }),
      resetScroll: false,
    })
  }
  const result = useView<Page>({ session }, { index, q, kind: query.kind, status: query.status })
  const { error, reload } = result
  const data = result.data ?? result.previous
  const loading = !result.data && !error
  useEffect(() => {
    if (result.data && page > 1 && !result.data.items.length)
      go(Math.max(1, Math.ceil(result.data.total / 20)), true)
  }, [result.data, page])
  return (
    <>
      <form
        className={styles.pair}
        onSubmit={e => {
          e.preventDefault()
          search(term)
        }}
      >
        <SelectField
          label={i ? 'Status' : '状态'}
          hideLabel
          value={status}
          options={options({
            all: ['全部', 'All'],
            open: states.open,
            in_progress: states.in_progress,
            waiting: states.waiting,
            resolved: states.resolved,
            closed: states.closed,
            cancelled: states.cancelled,
            done: ['已解决、关闭或取消', 'Completed'],
          })}
          onValueChange={v => {
            change({ status: v === 'all' ? undefined : (v ?? undefined) })
          }}
        />
        <SearchField
          label={i ? 'Search tickets' : '搜索工单'}
          hideLabel
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }}
          placeholder={i ? 'Title or number, press Enter' : '按标题或编号搜索，回车确认'}
          value={term}
          clearLabel={i ? 'Clear' : '清空'}
          onValueChange={v => {
            setTerm(v)
            if (!v) {
              search('')
            }
          }}
        />
      </form>
      {!data ? (
        <Load error={error} reload={reload} />
      ) : (
        <>
          {!data.items.length && <EmptyState title={i ? 'No matching tickets' : '暂无符合条件的工单'} />}
          <div className={styles.stack} aria-busy={loading}>
            {loading && <Spinner label={i ? 'Loading' : '加载中'} />}
            {data.items.map(t => (
              <Link
                key={t.id}
                to={list + '/' + t.id}
                className={styles.item}
                preload={false}
                state={state => ({ ...state, ticketSearch: undefined, ...origin })}
              >
                <TicketHeading ticket={t} />
                <div className={styles.actions}>
                  <small>
                    #{t.number} · {ticketLabel(t, i)}
                  </small>
                  <time dateTime={t.updated}>{date(t.updated)}</time>
                </div>
              </Link>
            ))}
          </div>
          <AccountPages page={page} total={data.total} go={go} busy={loading} />
        </>
      )}
    </>
  )
}

function Receipt({
  ticket,
  guest,
  back,
}: {
  ticket: Pick<Ticket, 'id' | 'number'>
  guest?: string
  back: string
}) {
  const { locale, i } = useLabels()
  const href = guest ? guestTicketPath(locale, ticket.id) : accountPath(locale, 'tickets', ticket.id)
  const { busy, copy, status } = useCopy(location.origin + href + (guest ? '\n' + guest : ''))
  return (
    <div className={styles.receipt} role="status">
      <h2>
        {i ? 'Feedback sent' : '反馈已提交'} #{ticket.number}
      </h2>
      {guest && (
        <>
          <p>
            {i
              ? 'Save both the link and private code. Anyone with both can read and reply to this ticket.'
              : '请保存工单链接和私密查询码。持有两者的人可以查看和回复此工单。'}
          </p>
          <code>{guest}</code>
          <div>
            <Button variant="secondary" onClick={copy} disabled={busy}>
              {status === 'copied'
                ? i
                  ? 'Copied'
                  : '已复制'
                : i
                  ? 'Copy link and code'
                  : '复制链接和查询码'}
            </Button>
          </div>
          {status === 'failed' && (
            <small>{i ? 'Copy the code and link manually.' : '请手动保存查询码及下方链接。'}</small>
          )}
        </>
      )}
      <div className={styles.line}>
        <ButtonLink variant="secondary" href={href}>
          {i ? 'View ticket' : '查看工单'}
        </ButtonLink>
        {back && <a href={back}>{i ? 'Return to page' : '返回原页面'}</a>}
      </div>
    </div>
  )
}

export function Composer({
  auth,
  ticket,
  done,
  appeal,
  onBusy,
}: {
  auth: Auth
  ticket?: Detail
  done?: () => void
  appeal?: number
  onBusy?: (busy: boolean) => void
}) {
  const { i, options } = useLabels()
  const [back] = useState(fromPage)
  const [type, choose] = useState('bug')
  const [page, setPage] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [receipt, setReceipt] = useState<Pick<Ticket, 'id' | 'number'>>()
  const images = useScreenshots(!!auth.session && !receipt, busy, fail)
  const { files, processing } = images
  const uploaded = useRef(new Map<File, string>())
  const pending = useRef<AbortController | null>(null)
  const last = useRef({ intent: '', token: '' })
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    if (receipt || (!body && !files.length && !title)) return
    const protect = (ev: BeforeUnloadEvent) => {
      ev.preventDefault()
      ev.returnValue = true
    }
    window.addEventListener('beforeunload', protect)
    return () => window.removeEventListener('beforeunload', protect)
  }, [receipt, body, files, title])
  async function submit() {
    if (pending.current || images.pending.current) return
    const controller = new AbortController()
    pending.current = controller
    onBusy?.(true)
    setBusy(true)
    fail('')
    try {
      const ids: string[] = []
      for (const { file } of files) {
        let id = uploaded.current.get(file)
        if (!id) {
          id = (await ask<{ id: string }>(auth, file, controller.signal)).id
          uploaded.current.set(file, id)
        }
        ids.push(id)
      }
      const payload = appeal
        ? { action: 'service_appeal', revision: appeal, body, files: ids }
        : ticket
          ? { action: 'reply', id: ticket.id, revision: ticket.revision, body, files: ids }
          : { action: 'create', category: type, title, body, page, files: ids }
      const intent = JSON.stringify(payload)
      if (intent !== last.current.intent) last.current = { intent, token: crypto.randomUUID() }
      if (appeal) {
        const locale = i ? 'en' : 'zh'
        const { send } = await import('./community/client')
        const res = await send<{ id: string }>(
          locale,
          auth.session,
          { ...payload, token: last.current.token },
          controller.signal,
        )
        if (!controller.signal.aborted) {
          setBody('')
          images.set([])
          setReceipt({ id: res.id, number: 0 })
          location.assign(accountPath(locale, 'tickets', res.id))
        }
        return
      }
      const result = await ask<Pick<Ticket, 'id' | 'number'>>(
        auth,
        { ...payload, token: last.current.token },
        controller.signal,
      )
      if (controller.signal.aborted) return
      if (auth.guest) remember(result.id, auth.guest)
      uploaded.current.clear()
      images.set([])
      setBody('')
      setTitle('')
      if (!ticket) setReceipt(result)
      done?.()
    } catch (e) {
      if (e instanceof Error && e.message === 'support_attachment') uploaded.current.clear()
      if (!controller.signal.aborted) fail(explain(e, i))
    } finally {
      pending.current = null
      onBusy?.(false)
      setBusy(false)
    }
  }
  if (receipt && appeal) return <LoadingRegion label={i ? 'Loading' : '加载中'} />
  if (receipt) return <Receipt ticket={receipt} guest={auth.guest} back={back} />
  const size = Array.from(body).length
  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        e.preventDefault()
        void images.add(e.dataTransfer.files)
      }}
    >
      {!ticket && !appeal && (
        <>
          <div className={styles.pair}>
            <SelectField
              label={i ? 'Feedback type' : '反馈类型'}
              disabled={busy}
              options={options(categories)}
              value={type}
              onValueChange={(v) => choose(v || 'bug')}
            />
            <TextField
              required
              label={i ? 'Title' : '标题'}
              value={title}
              disabled={busy}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={150}
            />
          </div>
          <TextField
            label={i ? 'Related GoFurry page (optional)' : '相关 GoFurry 页面（选填）'}
            value={page}
            disabled={busy}
            onChange={(e) => setPage(e.target.value)}
          />
        </>
      )}
      <Textarea
        required
        label={ticket ? (i ? 'Add information' : '补充信息') : i ? 'Description' : '详细描述'}
        description={size + (appeal ? ' / 2000' : ' / 5000')}
        rows={ticket ? 4 : 7}
        disabled={busy}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      {auth.session && (
        <ImagePicker images={images} busy={busy} remove={index => {
          uploaded.current.delete(files[index].file)
          images.set(files.filter((_, i) => i !== index))
          fail('')
        }} />
      )}
      {error && <div role="alert">{error}</div>}
      <div className={styles.line}>
        <Button
          type="submit"
          loading={busy}
          disabled={
            processing ||
            size > (appeal ? 2000 : 5000) ||
            !body.trim() ||
            (!appeal && !ticket && !title.trim())
          }
        >
          {appeal
            ? i
              ? 'Submit'
              : '提交'
            : ticket
              ? i
                ? 'Send reply'
                : '发送回复'
              : i
                ? 'Submit feedback'
                : '提交反馈'}
        </Button>
        {auth.guest && !ticket && (
          <small>
            {i
              ? 'Guest submission. Save your private code after submitting.'
              : '当前以游客身份提交，请在提交后保存私密查询码。'}
          </small>
        )}
      </div>
    </form>
  )
}

function Thread({ auth, id, reset }: { auth: Auth; id: string; reset?: () => void }) {
  const { i, date, locale } = useLabels()
  const [page, go] = useState(1)
  const { data, error, reload } = useView<Detail>(auth, { id, index: page })
  const [busy, lock] = useState(false)
  const [problem, fail] = useState('')
  const [notice, announce] = useState('')
  useEffect(() => {
    if (data && auth.guest) remember(id, auth.guest)
  }, [id, data, auth.guest])
  if (!data)
    return (
      <>
        <Load error={error} reload={reload} />
        {!!error && reset && <Button onClick={reset}>{i ? 'Use a guest code' : '使用游客查询码'}</Button>}
      </>
    )
  const active = !['resolved', 'closed', 'cancelled'].includes(data.status)
  async function action(cmd: 'cancel' | 'close') {
    if (busy) return
    lock(true)
    announce('')
    fail('')
    try {
      await ask(auth, { action: cmd, id, revision: data?.revision, token: crypto.randomUUID() })
      announce(cmd === 'cancel' ? (i ? 'Submission withdrawn' : '投稿已撤回') : (i ? 'Ticket closed' : '工单已关闭'))
      go(1)
      reload()
    } catch (e) {
      fail(explain(e, i))
    } finally {
      lock(false)
    }
  }
  function confirm(cmd: 'cancel' | 'close', label: string) {
    return (
      <ConfirmDialog
        title={label + '?'}
        trigger={
          <Button variant="secondary" disabled={busy}>
            {label}
          </Button>
        }
        closeLabel={i ? 'Close' : '关闭'}
        confirmLabel={label}
        cancelLabel={i ? 'Back' : '返回'}
        onConfirm={() => void action(cmd)}
      />
    )
  }
  return (
    <>
      <TicketHeading ticket={data} outcome={data.submission?.outcome} />
      <div className={styles.line}>
        <small>#{data.number} · {ticketLabel(data, i)}
          {data.kind === 'report' &&
            (data.target === 'image' ? (i ? ' · Image' : ' · 图片') : i ? ' · Link' : ' · 分享')}
        </small>
        <time dateTime={data.created}>{date(data.created)}</time>
      </div>
      {data.submission && (
        <div className={styles.details}>
          <p>
            {[
              data.submission.site_name,
              data.submission.identifier,
              data.submission.site,
              data.submission.game,
              data.submission.rating,
              data.submission.correction,
              data.submission.reference,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <small>
            {data.submission.credit ? (i ? 'Public credit' : '公开署名') : i ? 'Anonymous' : '匿名贡献'}
          </small>
        </div>
      )}
      {data.page && (
        <small>
          {i ? 'Related page' : '相关页面'} · {data.page === '/' ? (i ? 'Home' : '首页') : data.page}
        </small>
      )}
      <div className={styles.stack}>
        {data.history
          .slice()
          .reverse()
          .map((h) => (
            <article key={h.id} className={styles.item}>
              <div className={styles.actions}>
                {h.official ? (
                  <Publisher locale={locale} publisher={data.publisher} />
                ) : (
                  <strong>{i ? 'You' : '我'}</strong>
                )}
                <time dateTime={h.at}>{date(h.at)}</time>
              </div>
              {h.body && <p>{h.body}</p>}
              {h.files.length > 0 && <MessageImages auth={auth} ticket={id} files={h.files} />}
            </article>
          ))}
      </div>
      <Pager page={page} more={data.more} go={go} />
      {active && page === 1 && <Composer auth={auth} ticket={data} done={reload} />}
      {problem && <p role="alert">{problem}</p>}
      {notice && <p role="status">{notice}</p>}
      {active && (
        <div className={styles.finish}>
          {data.kind === 'submission'
            ? confirm('cancel', i ? 'Withdraw submission' : '撤回投稿')
            : confirm('close', i ? 'Close ticket' : '关闭工单')}
        </div>
      )}
    </>
  )
}
