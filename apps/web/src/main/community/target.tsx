import { useEffect, useState } from 'react'
import { publishedMediaURL } from '../../games/published-media'
import { SiteLogo } from '../../navigation/cards'
import { ComboboxField } from '../ui/picker-fields'
import { MediaFrame } from '../ui/media-frame'
import { useCommunity, useRead, s, type Kind, type Target } from './client'

export type SelectedTarget = { item: Target; base: string }
type Results = { base: string; results: { items: Target[] } }

export function TargetImage({ item, base, resolved }: { item: Target; base?: string; resolved?: string }) {
  const { locale, t } = useCommunity()
  const src = resolved ?? (item.image && (publishedMediaURL(item.image) ??
    (base && /^(games|sites)\//.test(item.image) ? base.replace(/\/$/, '') + '/' + item.image : undefined)))
  if (item.kind === 'site') return <SiteLogo className={s.siteLogo} name={item.name} locale={locale} src={src} />
  return <div className={s.gameCover}>
    <MediaFrame ratio="game" src={src} alt="" loading="lazy"
      emptyLabel={t('无封面', 'No cover')} errorLabel={t('无封面', 'No cover')} />
  </div>
}

export function TargetPicker({ kind, original, select }: {
  kind: Kind
  original: string
  select: (id: string, target?: SelectedTarget) => void
}) {
  const { t } = useCommunity()
  const game = kind === 'game'
  const [initial, prefill] = useState(original)
  const [input, type] = useState('')
  const [selected, choose] = useState<SelectedTarget>()
  const [composing, compose] = useState(false)
  const [query, search] = useState('')
  const keyword = !selected && !composing ? input.trim() : ''
  useEffect(() => {
    if (!keyword) return
    const timer = window.setTimeout(() => search(keyword), 300)
    return () => window.clearTimeout(timer)
  }, [keyword])
  const request = initial ? { action: 'search', kind, target: initial }
    : keyword && keyword === query ? { action: 'search', kind, q: query } : null
  const { data, error } = useRead<Results>(request)
  const items = data?.results.items ?? []
  const options = items.map(item => ({ value: item.id, label: item.name, item }))
  function change(item?: Target) {
    prefill('')
    const target = item && { item, base: data?.base ?? '' }
    choose(target)
    select(item?.id ?? '', target)
    type(item?.name ?? '')
    search('')
  }
  useEffect(() => {
    if (!initial || !data) return
    const item = data.results.items[0]
    if (item) {
      choose({ item, base: data.base })
      select(item.id, { item, base: data.base })
      type(item.name)
      prefill('')
    }
  }, [initial, data, select])
  const missing = t('未找到可用内容', 'No accessible results')
  return (
    <ComboboxField
      label={game ? t('选择游戏', 'Select game') : t('选择网站', 'Select site')}
      placeholder={game ? t('输入游戏名称搜索', 'Search by game name') : t('输入网站名称或域名搜索', 'Search by site name or domain')}
      filter={null}
      inputValue={input}
      value={selected ? { value: selected.item.id, label: selected.item.name } : null}
      options={options}
      onComposingChange={compose}
      loading={!!(initial || keyword) && !data && !error}
      error={error || (initial && data && !items.length ? missing : undefined)}
      emptyText={keyword ? missing : ''}
      loadingText={t('搜索中', 'Searching')}
      clearLabel={t('清除选择', 'Clear selection')}
      openLabel={t('显示选项', 'Show choices')}
      leading={selected && <TargetImage {...selected} />}
      onInputValueChange={(next, details) => {
        if (details.reason === 'input-change' || next === '') {
          change()
          type(next)
        }
      }}
      onValueChange={option => change(items.find(item => item.id === option?.value))}
      renderOption={option => {
        const item = options.find(x => x.value === option.value)?.item
        return item ? (
          <div className={s.entity}>
            <TargetImage item={item} base={data?.base} />
            <div>{item.name}<small>{game ? item.slug : item.domain}</small></div>
          </div>
        ) : option.label
      }}
    />
  )
}
