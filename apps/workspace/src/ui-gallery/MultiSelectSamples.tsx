import { useEffect, useRef, useState } from 'react'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { FunnelSimpleIcon } from '@phosphor-icons/react/dist/csr/FunnelSimple'
import { Button } from '../ui/actions/Actions'
import { ActionRow } from '../ui/actions/ActionRow'
import { FilterChip } from '../ui/choices/FilterChip'
import { SegmentedControl } from '../ui/choices/SegmentedControl'
import { MultiSelect } from '../ui/fields/MultiSelect'
import { Popover, PopoverClose } from '../ui/floating/Popover'
import layout from './Containers.module.scss'
import styles from './MultiSelectSamples.module.scss'

const tags = [
  ['w', 'Wolf'],
  ['f', 'Fox'],
  ['d', 'Dragon'],
  ['t', 'Tiger'],
  ['h', 'Husky'],
  ['sl', 'Snow Leopard'],
  ['aw', 'Arctic Wolf'],
  ['ls', 'Landscape'],
  ['p', 'Portrait'],
  ['i', 'Illustration'],
  ['cd', 'Character Design'],
  ['ca', 'Concept Art'],
  ['dp', 'Digital Painting'],
  ['wi', 'Winter'],
  ['fr', 'Forest'],
  ['n', 'Night'],
  ['sn', '雪原'],
  ['fo', '森林'],
  ['oc', '兽设'],
  ['av', '头像'],
  ['art', '插画'],
  ['jp', 'オオカミ'],
  ['yu', '月白 · Yuki'],
  ['kr', '겨울 숲'],
  ['st', 'Starry Sky'],
  ['long', 'NorthernLightsOverTheArcticOcean'],
  ['cn', '夏日漫游 · Coastal Sketchbook'],
  ['ar', 'Archive'],
].map(([value, label]) => ({ value, label, disabled: value === 'ar' }))
const limit = 20
const initial = (count: number) => tags.slice(0, count).map(item => item.value)
const normalize = (s: string) => s.trim().normalize().toLowerCase()

function labels(zh: boolean) {
  return {
    placeholder: zh ? '搜索标签' : 'Search tags',
    emptyText: zh ? '没有匹配的标签' : 'No matching tags',
    removeLabel: (label: string) => (zh ? '移除 ' : 'Remove ') + label,
    limitText: zh ? '最多选择 20 个标签' : 'Choose up to 20 tags',
    maxSelected: limit,
  }
}

function Comparison({ zh }: { zh: boolean }) {
  const [value, update] = useState(() => initial(3))
  const sizes = ['0', '3', '8', '20']
  const preset = sizes.find(n => Number(n) === value.length && value.every((id, i) => tags[i].value === id))
  const props = { ...labels(zh), options: tags, value, onValueChange: update }
  return (
    <section className={styles.comparison}>
      <div className={layout.inline}>
        <h2>{zh ? '已选标签布局' : 'Selected tags'}</h2>
        <SegmentedControl
          label={zh ? '预设数量' : 'Presets'}
          size="sm"
          value={preset ?? ''}
          options={sizes.map(value => ({ value, label: zh ? value + ' 个' : value }))}
          onValueChange={n => update(initial(Number(n)))}
        />
      </div>
      <div className={styles.pair}>
        <MultiSelect {...props} label="A · Inline" />
        <MultiSelect {...props} label="B · Detached" layout="detached" />
      </div>
      <p>
        {zh
          ? '两侧同步选择。输入为空时，按两次退格键可移除最后一个标签。'
          : 'Both fields share the selection. Press Backspace twice in an empty input to remove the last tag.'}
      </p>
    </section>
  )
}

function TagPicker({ zh }: { zh: boolean }) {
  const [options, setOptions] = useState(tags)
  const [selected, select] = useState(['aw'])
  const [input, change] = useState('')
  const [creating, setCreating] = useState<string>()
  const [failed, setFailed] = useState<string>()
  const timer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const name = input.trim().normalize()
  const key = normalize(name)
  const valid = key !== '' && Array.from(name).length <= 32 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(name)
  const unique = !options.some(item => normalize(item.label) === key)
  const message =
    key === 'taken'
      ? zh
        ? '标签已存在，请换一个名称'
        : 'Name already taken. Try another.'
      : zh
        ? '创建失败，请修改名称后重试'
        : 'Creation failed. Edit the name to retry.'
  function create() {
    if (timer.current !== undefined) return
    setCreating(input)
    timer.current = window.setTimeout(() => {
      timer.current = undefined
      setCreating(undefined)
      if (key === 'error' || key === 'taken') {
        setFailed(input)
        return
      }
      const value = crypto.randomUUID()
      setOptions(current => [...current, { label: name, value, disabled: false }])
      select(current => (current.length >= limit ? current : [...current, value]))
      change(current => (current === input ? '' : current))
    }, 850)
  }
  return (
    <MultiSelect
      {...labels(zh)}
      label={zh ? '编辑标签' : 'Edit tags'}
      options={options}
      value={selected}
      onValueChange={select}
      inputValue={input}
      onInputValueChange={next => {
        change(next)
        setFailed(undefined)
      }}
      description={
        zh
          ? '输入新名称后选择创建。输入 Error 或 Taken 可模拟失败或重名。'
          : 'Choose Create for a new name. Try Error or Taken to simulate a failure or conflict.'
      }
      loading={creating === input}
      loadingText={zh ? '正在创建标签…' : 'Creating tag…'}
      suggestionError={failed === input ? message : undefined}
      action={
        valid && unique && !creating
          ? {
              label: zh ? '创建标签「' + name + '」' : 'Create “' + name + '”',
              icon: <PlusIcon />,
              onActivate: create,
            }
          : undefined
      }
    />
  )
}

function TagFilters({ zh }: { zh: boolean }) {
  const [applied, apply] = useState<string[]>([])
  const [draft, edit] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'persistent' | 'floating'>('persistent')
  const title = zh ? '筛选标签' : 'Filter tags'
  const copy = labels(zh)
  return (
    <div className={styles.filters}>
      <div className={layout.inline}>
        <Popover
          size="lg"
          title={title}
          open={open}
          onOpenChange={next => {
            if (next) edit(applied)
            setOpen(next)
          }}
          trigger={
            <Button icon={<FunnelSimpleIcon />}>
              {title}
              {applied.length > 0 && <span className={styles.count}>{applied.length}</span>}
            </Button>
          }
          footer={
            <div className={layout.inline}>
              <Button variant="ghost" onClick={() => edit([])}>
                {zh ? '重置' : 'Reset'}
              </Button>
              <ActionRow>
                <PopoverClose render={<Button variant="ghost">{zh ? '取消' : 'Cancel'}</Button>} />
                <Button
                  variant="primary"
                  onClick={() => {
                    apply(draft)
                    setOpen(false)
                  }}
                >
                  {zh ? '应用' : 'Apply'}
                </Button>
              </ActionRow>
            </div>
          }
        >
          <MultiSelect
            {...copy}
            label={zh ? '标签' : 'Tags'}
            layout="detached"
            options={tags}
            value={draft}
            onValueChange={edit}
            persistent={mode === 'persistent'}
          />
        </Popover>
        <SegmentedControl
          size="sm"
          label={zh ? '候选列表' : 'Suggestions'}
          value={mode}
          onValueChange={setMode}
          options={[
            { value: 'persistent', label: zh ? '常驻' : 'In panel' },
            { value: 'floating', label: zh ? '浮动' : 'Floating' },
          ]}
        />
      </div>
      {applied.length > 0 && (
        <div className={styles.applied}>
          {applied.map(id => {
            const { label } = tags.find(item => item.value === id)!
            return (
              <FilterChip
                key={id}
                label={label}
                size="sm"
                removeLabel={copy.removeLabel(label)}
                onRemove={() => apply(applied.filter(key => key !== id))}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

export function MultiSelectSamples({ zh }: { zh: boolean }) {
  return (
    <article className={layout.page}>
      <h1>MultiSelect</h1>
      <Comparison zh={zh} />
      <div className={styles.pair}>
        <section>
          <h2>TagPicker</h2>
          <TagPicker zh={zh} />
        </section>
        <section>
          <h2>{zh ? '标签筛选 · Popover' : 'Tag filters · Popover'}</h2>
          <TagFilters zh={zh} />
        </section>
      </div>
      <h2>{zh ? '字段状态' : 'Field states'}</h2>
      <div className={layout.trio}>
        <MultiSelect options={tags} label={zh ? '禁用' : 'Disabled'} disabled defaultValue={['sl', 'sn']} />
        <MultiSelect options={tags} label={zh ? '只读' : 'Read only'} readOnly defaultValue={['jp', 'yu']} />
        <MultiSelect
          {...labels(zh)}
          options={tags}
          label={zh ? '审核标签' : 'Review tags'}
          variant="outline"
          size="sm"
          defaultValue={['long', 'kr']}
          required
          error={zh ? '请检查所选标签' : 'Check the selected tags'}
        />
      </div>
    </article>
  )
}
