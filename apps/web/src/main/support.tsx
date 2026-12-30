import { useContext, useEffect, useRef, useState } from 'react'
import { CurrentAccount, signIn } from '../account/current'
import { Publisher } from '@gofurry/account/notifications'
import { useCopy } from '../use-copy'
import { usePreferences } from '../preferences'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/ssr/ArrowLeft'
import { Button, ButtonLink } from './ui/actions'
import { Status } from './ui/data-display'
import type { FeedbackTone } from './ui/feedback'
import { ConfirmDialog, Dialog } from './ui/dialogs'
import { TextField, Textarea, SearchField } from './ui/fields'
import { SelectField } from './ui/picker-fields'
import {
  ask,
  categories,
  ticketLabel,
  states,
  checkFiles,
  screenshot,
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

type Mode = 'new' | 'list' | 'detail'
function useLabels() {
  const { locale } = usePreferences()
  const i = locale === 'zh' ? 0 : 1
  const home = (i ? '' : '/zh') + '/support'
  const list = home + '/tickets'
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
  const hub = (i ? '' : '/zh') + '/contribute'
  const back = mode === 'list' ? hub : session ? list : home
  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <h1>{mode === 'new' ? feedback : mode === 'list' ? mine : i ? 'Ticket details' : '工单详情'}</h1>
        {mode === 'new' ? (
          <div className={styles.line}>
            <a href={(i ? '' : '/zh') + '/submit'}>{i ? 'Submit content' : '内容投稿'}</a>
            {session && <a href={list}>{mine}</a>}
          </div>
        ) : (mode === 'list' || !entry.checking) && (
          <ButtonLink variant="ghost" size="compact" href={back}>
            <ArrowLeftIcon size={16} aria-hidden />
            {mode === 'list' ? (i ? 'Submissions and feedback' : '投稿与反馈') : session ? mine : feedback}
          </ButtonLink>
        )}
      </header>
      {entry.checking ? (
        <p role="status">…</p>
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
  if (mode === 'list')
    return session ? (
      <Tickets session={session} />
    ) : (
      <Button onClick={() => signIn()}>{i ? 'Sign in to view' : '登录后查看'}</Button>
    )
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
  return { ...(query === result?.query ? result : {}), reload: () => refresh((v) => v + 1) }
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
    <div className={styles.line} role="alert">
      {explain(error, i)}{' '}
      <Button variant="ghost" onClick={reload}>
        {i ? 'Retry' : '重试'}
      </Button>
    </div>
  ) : (
    <p role="status">…</p>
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

function Tickets({ session }: { session: string }) {
  const { list, i, date, options } = useLabels()
  const [page, go] = useState(1)
  const [status, setStatus] = useState('all')
  const [term, setTerm] = useState('')
  const [q, search] = useState('')
  const { data, error, reload } = useView<Page>(
    { session },
    { index: page, q, status: status === 'all' ? '' : status },
  )
  return (
    <>
      <form
        className={styles.pair}
        onSubmit={(e) => {
          e.preventDefault()
          go(1)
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
            done: ['已解决、关闭或取消', 'Completed'],
          })}
          onValueChange={(v) => {
            setStatus(v || 'all')
            go(1)
          }}
        />
        <SearchField
          label={i ? 'Search tickets' : '搜索工单'}
          hideLabel
          placeholder={i ? 'Title or number, press Enter' : '按标题或编号搜索，回车确认'}
          value={term}
          clearLabel={i ? 'Clear' : '清空'}
          onValueChange={(v) => {
            setTerm(v)
            if (!v) {
              search('')
              go(1)
            }
          }}
        />
      </form>
      {!data ? (
        <Load error={error} reload={reload} />
      ) : (
        <>
          {!data.items.length && (
            <p className={styles.muted}>{i ? 'No matching tickets' : '暂无符合条件的工单'}</p>
          )}
          <div className={styles.stack}>
            {data.items.map((t) => (
              <a key={t.id} href={list + '/' + t.id} className={styles.item}>
                <TicketHeading ticket={t} />
                <div className={styles.actions}>
                  <small>#{t.number} · {ticketLabel(t, i)}</small>
                  <time dateTime={t.updated}>{date(t.updated)}</time>
                </div>
              </a>
            ))}
          </div>
          <Pager page={page} more={data.more} go={go} />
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
  const { list, i } = useLabels()
  const href = list + '/' + ticket.id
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
        <a href={href}>{i ? 'View ticket' : '查看工单'} →</a>
        {back && <a href={back}>{i ? 'Return to page' : '返回原页面'}</a>}
      </div>
    </div>
  )
}

function Composer({ auth, ticket, done }: { auth: Auth; ticket?: Detail; done?: () => void }) {
  const { i, options } = useLabels()
  const [back] = useState(fromPage)
  const [type, choose] = useState('bug')
  const [page, setPage] = useState(back)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [receipt, setReceipt] = useState<Pick<Ticket, 'id' | 'number'>>()
  const picker = useRef<HTMLInputElement>(null)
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
  function add(next: FileList) {
    if (!auth.session) return
    if (busy) return
    try {
      const combined = files.concat(Array.from(next))
      checkFiles(combined)
      setFiles(combined)
      fail('')
    } catch (e) {
      fail(explain(e, i))
    }
  }
  async function submit() {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    fail('')
    try {
      const ids: string[] = []
      for (const file of files) {
        let id = uploaded.current.get(file)
        if (!id) {
          id = (await ask<{ id: string }>(auth, await screenshot(file), controller.signal)).id
          uploaded.current.set(file, id)
        }
        ids.push(id)
      }
      const payload = ticket
        ? { action: 'reply', id: ticket.id, revision: ticket.revision, body, files: ids }
        : { action: 'create', category: type, title, body, page, files: ids }
      const intent = JSON.stringify(payload)
      if (intent !== last.current.intent) last.current = { intent, token: crypto.randomUUID() }
      const result = await ask<Pick<Ticket, 'id' | 'number'>>(
        auth,
        { ...payload, token: last.current.token },
        controller.signal,
      )
      if (controller.signal.aborted) return
      if (auth.guest) remember(result.id, auth.guest)
      uploaded.current.clear()
      setFiles([])
      setBody('')
      setTitle('')
      if (!ticket) setReceipt(result)
      done?.()
    } catch (e) {
      if (e instanceof Error && e.message === 'support_attachment') uploaded.current.clear()
      if (!controller.signal.aborted) fail(explain(e, i))
    } finally {
      pending.current = null
      setBusy(false)
    }
  }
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
        add(e.dataTransfer.files)
      }}
    >
      {!ticket && (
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
            placeholder="/workspace/gallery/"
            value={page}
            disabled={busy}
            onChange={(e) => setPage(e.target.value)}
          />
        </>
      )}
      <Textarea
        required
        label={ticket ? (i ? 'Add information' : '补充信息') : i ? 'Description' : '详细描述'}
        description={size + ' / 5000'}
        rows={ticket ? 4 : 7}
        disabled={busy}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      {auth.session && (
        <div className={styles.attach}>
          <input
            type="file"
            multiple
            hidden
            ref={picker}
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              if (e.target.files) add(e.target.files)
              e.target.value = ''
            }}
          />
          <div className={styles.line}>
            <Button
              variant="secondary"
              size="compact"
              disabled={busy || files.length >= 3}
              onClick={() => picker.current?.click()}
            >
              {i ? 'Add images' : '添加图片'}
            </Button>
            <small>
              {i
                ? 'Drop up to 3 screenshots. Compressed locally to WebP, up to 2048 px and 1 MiB each.'
                : '或拖入最多 3 张截图。本地压缩为 WebP，最长边 2048 px，每张最多 1 MiB。'}
            </small>
          </div>
          {files.map((f, n) => (
            <div key={n} className={styles.file}>
              <span>
                {f.name} · {(f.size / 1024 ** 2).toFixed(2)} MiB
              </span>
              <Button
                size="compact"
                disabled={busy}
                variant="ghost"
                onClick={() => {
                  uploaded.current.delete(f)
                  setFiles(files.filter((_, j) => j !== n))
                }}
              >
                {i ? 'Remove' : '移除'}
              </Button>
            </div>
          ))}
        </div>
      )}
      {error && <div role="alert">{error}</div>}
      <div className={styles.line}>
        <Button
          type="submit"
          loading={busy}
          disabled={size > 5000 || !body.trim() || (!ticket && !title.trim())}
        >
          {ticket ? (i ? 'Send reply' : '发送回复') : i ? 'Submit feedback' : '提交反馈'}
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

function Attachment({ auth, id, asset }: { auth: Auth; id: string; asset: string }) {
  const { i } = useLabels()
  const [open, show] = useState(false)
  const [url, link] = useState('')
  const [error, fail] = useState('')
  const [loading, setLoading] = useState(false)
  async function access(download = false) {
    setLoading(true)
    fail('')
    try {
      const res = await ask<{ url: string }>(auth, { action: 'access', id, asset, download })
      if (download) {
        const a = document.createElement('a')
        a.href = res.url
        a.rel = 'noreferrer'
        a.download = ''
        a.click()
      } else {
        link(res.url)
        show(true)
      }
    } catch (e) {
      fail(explain(e, i))
    } finally {
      setLoading(false)
    }
  }
  return (
    <>
      <Button variant="secondary" size="compact" loading={loading} onClick={() => void access()}>
        {i ? 'View image' : '查看图片'}
      </Button>
      <Dialog
        title={i ? 'Attachment' : '图片附件'}
        size="wide"
        closeLabel={i ? 'Close' : '关闭'}
        control={{ open, onOpenChange: show }}
        footer={
          <>
            <a href={url} target="_blank" rel="noreferrer">
              {i ? 'Full size' : '放大查看'}
            </a>
            <Button onClick={() => void access(true)}>{i ? 'Download' : '下载'}</Button>
          </>
        }
      >
        {url && (
          <img
            alt={i ? 'Attached image' : '工单图片'}
            className={styles.preview}
            src={url}
            referrerPolicy="no-referrer"
            onError={() =>
              fail(i ? 'Could not load image. Reopen it to retry.' : '图片加载失败，请重新打开。')
            }
          />
        )}
        {error && <p role="alert">{error}</p>}
      </Dialog>
      {error && !open && <small role="alert">{error}</small>}
    </>
  )
}

function Thread({ auth, id, reset }: { auth: Auth; id: string; reset: () => void }) {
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
        {!!error && <Button onClick={reset}>{i ? 'Use a guest code' : '使用游客查询码'}</Button>}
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
              {h.files.length > 0 && (
                <div className={styles.files}>
                  {h.files.map((f) =>
                    f.expired ? (
                      <span key={f.id}>{i ? 'Attachment expired' : '附件已过期'}</span>
                    ) : (
                      <Attachment key={f.id} auth={auth} asset={f.id} id={id} />
                    ),
                  )}
                </div>
              )}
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
