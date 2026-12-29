import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { ActionRow } from '../ui/actions/ActionRow'
import { Button } from '../ui/actions/Actions'
import { Card } from '../ui/components/Card'
import { Kbd } from '../ui/components/Kbd'
import { SearchField } from '../ui/fields/SearchField'
import { FieldSizes } from './FieldSizes'
import layout from './Containers.module.scss'
import overlay from './Behaviors.module.scss'
import styles from './FieldSamples.module.scss'

type Sample = { zh: boolean }
const folders = ['Hokkaido · 北海道', 'Coasts · 海岸', 'Landscapes · 风景', 'Illustrations · 插画']
function matches(query: string) {
  return folders.filter(folder => folder.toLowerCase().includes(query.toLowerCase()))
}
function result(query: string, zh: boolean) {
  const count = matches(query).length
  return zh ? '匹配 ' + count + ' 个文件夹' : count + (count === 1 ? ' matching folder' : ' matching folders')
}

function LocalSearch({ zh }: Sample) {
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      const target = event.target
      if (
        event.key !== '/' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229
      )
        return
      if (
        !(target instanceof HTMLElement) ||
        target.isContentEditable ||
        target.closest('input,textarea,select,[role="textbox"]')
      )
        return
      if (document.querySelector('[role="dialog"],[role="menu"],[aria-modal="true"]')) return
      event.preventDefault()
      ref.current?.focus()
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])
  return (
    <div className={styles.stack}>
      <SearchField
        ref={ref}
        label={zh ? '即时过滤' : 'Instant filter'}
        shortcut="/"
        aria-keyshortcuts="/"
        autoComplete="off"
        clearLabel={zh ? '清除过滤' : 'Clear filter'}
        value={query}
        onValueChange={setQuery}
        placeholder={zh ? '搜索文件夹' : 'Find a folder'}
      />
      <output>{matches(query).join('  /  ') || result(query, zh)}</output>
    </div>
  )
}

function SubmitSearch({ zh }: Sample) {
  const [query, setQuery] = useState('')
  const [submitted, submit] = useState('')
  return (
    <form
      className={styles.stack}
      role="search"
      onSubmit={e => {
        e.preventDefault()
        submit(query)
      }}
    >
      <div className={styles.join}>
        <SearchField
          label={zh ? '提交搜索' : 'Submit search'}
          variant="outline"
          name="q"
          value={query}
          onValueChange={v => {
            setQuery(v)
            submit('')
          }}
          clearLabel={zh ? '清除搜索' : 'Clear search'}
          placeholder={zh ? '输入关键词后按 Enter' : 'Type a query and press Enter'}
          onKeyDown={e => {
            if (e.key === 'Escape' && submitted) {
              e.preventDefault()
              submit('')
            }
          }}
        />
        <Button type="submit">{zh ? '搜索' : 'Search'}</Button>
      </div>
      <output>
        {submitted
          ? result(submitted, zh) + (zh ? ' · Esc 收起结果' : ' · Esc hides the result')
          : zh
            ? '仅提交时匹配本地文件夹。'
            : 'Match local folders on submit.'}
      </output>
    </form>
  )
}

function DelayedSearch({ zh }: Sample) {
  const [query, setQuery] = useState('')
  const [delay, setDelay] = useState(800)
  const [busy, setBusy] = useState(false)
  const [completed, setCompleted] = useState('')
  const responses = useRef(new Set<number>())
  useEffect(() => {
    const timers = responses.current
    return () => {
      timers.forEach(timer => window.clearTimeout(timer))
      timers.clear()
    }
  }, [])
  useEffect(() => {
    setBusy(false)
    if (!query) {
      setCompleted('')
      return
    }
    let stale = false
    const debounce = window.setTimeout(() => {
      setBusy(true)
      // The local response can arrive after a later, faster search.
      const response = window.setTimeout(() => {
        responses.current.delete(response)
        if (stale) return
        setCompleted(query)
        setBusy(false)
      }, delay)
      responses.current.add(response)
    }, 250)
    return () => {
      stale = true
      window.clearTimeout(debounce)
    }
  }, [query, delay])
  return (
    <>
      <div className={layout.inline + ' ' + styles.timing}>
        <h2 className={styles.heading}>{zh ? '模拟异步搜索' : 'Simulated search'}</h2>
        <ActionRow>
          {[80, 800, 3000].map((ms, i) => (
            <Button
              size="sm"
              variant="ghost"
              key={ms}
              aria-pressed={ms === delay}
              onClick={() => setDelay(ms)}
            >
              {(zh ? ['快速', '普通', '慢速'] : ['Fast', 'Normal', 'Slow'])[i]} · {ms} ms
            </Button>
          ))}
        </ActionRow>
      </div>
      <div className={styles.async}>
        <SearchField
          label={zh ? '搜索资源' : 'Search resources'}
          hideLabel
          placeholder={zh ? '输入海岸或 Hokkaido' : 'Try Coasts or Hokkaido'}
          loading={busy}
          value={query}
          onValueChange={setQuery}
          clearLabel={zh ? '清除关键词' : 'Clear query'}
        />
        <output>
          {busy
            ? zh
              ? '正在搜索…'
              : 'Searching…'
            : query && completed !== query
              ? zh
                ? '等待输入结束…'
                : 'Waiting for input…'
              : result(completed, zh)}
        </output>
      </div>
      <p className={styles.note}>
        {zh
          ? '停顿 250 ms 后开始搜索。加载时可继续输入或清空。'
          : 'Search starts after a 250 ms pause. Keep typing or clear while loading.'}
      </p>
    </>
  )
}

function InOverlay({ zh }: Sample) {
  const [value, change] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  return (
    <Dialog.Root>
      <Dialog.Trigger render={<Button variant="outline" />}>
        {zh ? '在浮层中搜索' : 'Search in overlay'}
      </Dialog.Trigger>
      <Dialog.Portal data-workspace-design="">
        <Dialog.Backdrop className={overlay.backdrop} />
        <Dialog.Popup data-surface="elevated" className={overlay.dialog} initialFocus={ref}>
          <Dialog.Title className={styles.title}>{zh ? '搜索文件夹' : 'Find a folder'}</Dialog.Title>
          <Dialog.Description>
            {zh ? 'Esc 先清空关键词，再按一次关闭。' : 'Escape clears the query. Press again to close.'}
          </Dialog.Description>
          <SearchField
            ref={ref}
            label={zh ? '文件夹名称' : 'Folder name'}
            value={value}
            onValueChange={change}
            clearLabel={zh ? '清除搜索' : 'Clear search'}
          />
          <footer>
            <Dialog.Close render={<Button />}>{zh ? '关闭' : 'Close'}</Dialog.Close>
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Example({
  initial = '',
  zh,
  ...props
}: Sample & { initial?: string } & Omit<ComponentProps<typeof SearchField>, 'onValueChange' | 'value'>) {
  const [value, change] = useState(initial)
  return (
    <SearchField
      {...props}
      error={value && !/[\p{L}\p{N}]/u.test(value) ? props.error : undefined}
      value={value}
      onValueChange={change}
      clearLabel={zh ? '清除搜索' : 'Clear search'}
    />
  )
}

export function SearchFieldSamples({ zh }: Sample) {
  return (
    <article className={layout.page}>
      <h1>SearchField</h1>
      <div className={styles.intro}>
        <LocalSearch zh={zh} />
        <SubmitSearch zh={zh} />
      </div>
      <DelayedSearch zh={zh} />
      <h2>{zh ? '类型与尺寸' : 'Variants and sizes'}</h2>
      <FieldSizes zh={zh} search />
      <h2>{zh ? '只读、禁用与错误' : 'Read-only, disabled and error'}</h2>
      <div className={styles.grid}>
        <Example zh={zh} readOnly label={zh ? '只读' : 'Read-only'} initial="Hokkaido" />
        <Example zh={zh} disabled variant="outline" label={zh ? '禁用' : 'Disabled'} initial="Coasts" />
        <Example
          zh={zh}
          label={zh ? '关键词' : 'Keyword'}
          initial="***"
          error={zh ? '请输入文字或数字。' : 'Enter a letter or a number.'}
        />
      </div>
      <h2>{zh ? '搜索与操作' : 'Search and actions'}</h2>
      <div className={styles.grid}>
        {(['subtle', 'surface', 'outline'] as const).map(variant => (
          <Card key={variant} variant={variant}>
            <Example
              zh={zh}
              size="sm"
              label={variant[0].toUpperCase() + variant.slice(1)}
              placeholder={zh ? '搜索目录' : 'Search folders'}
            />
          </Card>
        ))}
      </div>
      <div className={styles.tools}>
        <Example
          zh={zh}
          label={zh ? '搜索图片' : 'Search images'}
          hideLabel
          placeholder={zh ? '搜索图片' : 'Search images'}
        />
        <InOverlay zh={zh} />
      </div>
      <p className={styles.keys}>
        {zh ? '键帽样式示例，未绑定' : 'Keycap examples only, unbound'} <Kbd>Ctrl + K</Kbd> <Kbd>⌘ K</Kbd>
      </p>
    </article>
  )
}
