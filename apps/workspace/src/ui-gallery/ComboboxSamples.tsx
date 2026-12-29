import { useEffect, useRef, useState } from 'react'
import { UserIcon } from '@phosphor-icons/react/dist/csr/User'
import { GlobeIcon } from '@phosphor-icons/react/dist/csr/Globe'
import { TagIcon } from '@phosphor-icons/react/dist/csr/Tag'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { Autocomplete, Combobox } from '../ui/fields/Combobox'
import type { SelectOption } from '../ui/fields/Select'
import { authors, hosts, tags, choiceLabels, suggestionLabels } from './suggestions'
import { Filters } from './PopoverSamples'
import layout from './Containers.module.scss'
import styles from './ComboboxSamples.module.scss'

type Scenario = 'normal' | 'slow' | 'failure'
type Result = { query: string; scenario: Scenario; items: SelectOption[]; failed?: boolean }

// A slow "w" deliberately finishes after a subsequent "wo", even after abort.
function useExamples(source: SelectOption[], scenario: Scenario, zh: boolean) {
  const [open, onOpenChange] = useState(false)
  const [query, setQuery] = useState<string | null>(null)
  const term = open ? (query?.trim().toLowerCase() ?? '') : ''
  const lateResponses = useRef(new Set<number>())
  const [requesting, setRequesting] = useState('')
  const [response, setResponse] = useState<Result>()
  const current = response?.query === term && response.scenario === scenario ? response : undefined
  useEffect(() => {
    const timers = lateResponses.current
    return () => {
      for (const timer of timers) window.clearTimeout(timer)
      timers.clear()
    }
  }, [open])
  useEffect(() => {
    setRequesting('')
    setResponse(undefined)
    if (!term) return
    const controller = new AbortController()
    const debounce = window.setTimeout(() => {
      const late = term === 'w'
      setRequesting(term)
      const request = window.setTimeout(
        () => {
          lateResponses.current.delete(request)
          const items = source.filter(
            item => item.label.toLowerCase().includes(term) || (term === '狼' && item.label.includes('Wolf')),
          )
          if (!controller.signal.aborted)
            setResponse({ query: term, scenario, items, failed: scenario === 'failure' })
        },
        late || scenario === 'slow' ? 1100 : 60,
      )
      if (late) lateResponses.current.add(request)
      else controller.signal.addEventListener('abort', () => window.clearTimeout(request))
    }, 250)
    return () => {
      window.clearTimeout(debounce)
      controller.abort()
    }
  }, [term, scenario, source])
  return {
    query,
    setQuery,
    pending: !!term && !current,
    props: {
      open,
      onOpenChange,
      filter: 'external' as const,
      options: current?.items ?? [],
      loading: !!term && requesting === term && !current,
      loadingText: zh ? '正在查找…' : 'Searching…',
      suggestionError: current?.failed
        ? zh
          ? '暂时无法加载建议，请重新输入'
          : 'Suggestions unavailable. Try typing again.'
        : undefined,
    },
  }
}

const people = authors.map(label => ({ value: label, label }))
function AsyncFields({ zh }: { zh: boolean }) {
  const [scenario, change] = useState<Scenario>('normal')
  const tag = useExamples(tags, scenario, zh)
  const author = useExamples(people, scenario, zh)
  const prompt = zh ? '输入文字开始查找' : 'Type to search'
  return (
    <>
      <div className={styles.mode}>
        <SegmentedControl
          size="sm"
          label={zh ? '模拟响应' : 'Simulated response'}
          value={scenario}
          onValueChange={change}
          options={[
            { value: 'normal', label: zh ? '正常' : 'Normal' },
            { value: 'slow', label: zh ? '慢响应' : 'Slow' },
            { value: 'failure', label: zh ? '失败' : 'Failure' },
          ]}
        />
        <span>{zh ? '试试先输入 w，稍停后补上 o。' : 'Try w, pause briefly, then add o.'}</span>
      </div>
      <div className={layout.trio}>
        <Combobox
          {...choiceLabels(zh)}
          {...tag.props}
          label={zh ? '查找标签' : 'Find a tag'}
          placeholder={prompt}
          selectedOption={tags[0]}
          defaultValue={tags[0].value}
          query={tag.query}
          onQueryChange={tag.setQuery}
          emptyText={tag.pending ? '' : tag.query?.trim() ? choiceLabels(zh).emptyText : prompt}
        />
        <Autocomplete
          {...suggestionLabels(zh)}
          {...author.props}
          emptyText={author.pending ? '' : author.query?.trim() ? suggestionLabels(zh).emptyText : prompt}
          label={zh ? '查找作者' : 'Find an author'}
          placeholder={prompt}
          value={author.query ?? ''}
          onValueChange={author.setQuery}
        />
      </div>
    </>
  )
}

export function ComboboxSamples({ zh }: { zh: boolean }) {
  return (
    <article className={layout.page + ' ' + styles.samples}>
      <h1>Combobox</h1>
      <h2>{zh ? '搜索选择' : 'Search and select'}</h2>
      <div className={layout.trio}>
        <Combobox
          {...choiceLabels(zh)}
          label={zh ? '标签' : 'Tag'}
          defaultValue="wolf"
          leading={<TagIcon />}
          options={tags}
          description={
            zh
              ? '选择候选项后生效。按 Esc 恢复原值。'
              : 'Choose a match to commit. Esc restores the previous choice.'
          }
        />
        <Combobox
          {...choiceLabels(zh)}
          label={zh ? '相关标签' : 'Related tag'}
          size="sm"
          variant="outline"
          options={tags}
        />
      </div>
      <h2>Autocomplete</h2>
      <div className={layout.trio}>
        <Autocomplete
          {...suggestionLabels(zh)}
          label={zh ? '作者' : 'Author'}
          options={authors}
          leading={<UserIcon />}
          openOnFocus
          placeholder={zh ? '输入或选择作者' : 'Enter or choose an author'}
          description={
            zh ? '可以保留自填内容，也可以继续修改建议。' : 'Keep your own text or edit a suggestion.'
          }
        />
        <Autocomplete
          {...suggestionLabels(zh)}
          label={zh ? '来源域名' : 'Source host'}
          options={hosts}
          leading={<GlobeIcon />}
          variant="outline"
          size="sm"
          placeholder="example.com"
        />
      </div>
      <h2>{zh ? '异步候选' : 'Async suggestions'}</h2>
      <AsyncFields zh={zh} />
      <h2>{zh ? '字段状态' : 'Field states'}</h2>
      <div className={layout.trio}>
        <Combobox
          {...choiceLabels(zh)}
          label={zh ? '主标签' : 'Primary tag'}
          required
          error={zh ? '请选择一个标签' : 'Choose a tag'}
          options={tags}
        />
        <Autocomplete
          {...suggestionLabels(zh)}
          label={zh ? '只读作者' : 'Read-only author'}
          readOnly
          defaultValue="Wren"
          options={authors}
        />
        <Combobox
          {...choiceLabels(zh)}
          label={zh ? '已停用' : 'Disabled'}
          disabled
          defaultValue="fox"
          options={tags}
        />
      </div>
      <h2>Popover</h2>
      <Filters zh={zh} metadata />
    </article>
  )
}
