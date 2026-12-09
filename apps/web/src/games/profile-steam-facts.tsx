import { useState } from 'react'
import { Button } from '../main/ui/actions'
import { marketLabel, profileCopy } from './profile-copy'
import { utcDate, type PublicSteamChange } from './profile-data'
import { readGameChanges, type ProfilePage } from './profile-load'
import styles from './profile.module.scss'

const copy = {
  zh: { recent: 'Steam 变化记录', all: '查看变化历史', more: '更多变化', failed: '变化记录暂不可用。', empty: '暂无可核实的变化。' },
  en: { recent: 'Steam change history', all: 'View change history', more: 'More changes', failed: 'Change history is temporarily unavailable.', empty: 'No verified changes yet.' },
}

const events: Record<string, [string, string]> = {
  game_became_available: ['观察到可用','Observed available'], game_availability_withdrawn: ['回到待发行状态','Returned to upcoming'],
  game_release_plan_changed: ['发行计划变化','Release plan changed'], game_became_free: ['转为免费','Became free'],
  game_became_paid: ['转为付费','Became paid'], game_price_state_changed: ['价格状态变化','Price state changed'],
  game_price_currency_changed: ['报价币种变化','Quote currency changed'], game_price_decreased: ['价格下降','Price decreased'],
  game_price_increased: ['价格上涨','Price increased'], game_discount_started: ['折扣开始','Discount started'],
  game_discount_ended: ['折扣结束','Discount ended'], game_discount_changed: ['折扣变化','Discount changed'],
  windows_support_added: ['新增 Windows 支持','Windows support added'], windows_support_removed: ['移除 Windows 支持','Windows support removed'],
  mac_support_added: ['新增 macOS 支持','macOS support added'], mac_support_removed: ['移除 macOS 支持','macOS support removed'],
  linux_support_added: ['新增 Linux 支持','Linux support added'], linux_support_removed: ['移除 Linux 支持','Linux support removed'],
}
export function SteamChangeHistory({ changes, page }: { changes: PublicSteamChange[]; page: ProfilePage }) {
  const m = copy[page.locale]
  const [loaded, setLoaded] = useState<{ items: PublicSteamChange[]; after?: string }>()
  const [status, setStatus] = useState<'idle' | 'loading' | 'failed'>('idle')
  async function load() {
    setStatus('loading')
    try {
      const result = await readGameChanges({ data: { id: page.id, region: page.region, locale: page.locale, after: loaded?.after } })
      if (!result) { setStatus('failed'); return }
      setLoaded(previous => ({ after: result.after, items: [...(previous?.items ?? []), ...result.items] }))
      setStatus('idle')
    } catch { setStatus('failed') }
  }
  const items = loaded?.items ?? changes
  return <div>
    <h3>{m.recent}</h3>
    {items.length ? <ul className={styles.news}>{items.map((item,index) => <li key={item.day + item.code + item.market + index}>
      <time dateTime={item.day}>{utcDate(item.day,page.locale)} UTC</time>
      <strong>{events[item.code]?.[page.locale === 'zh' ? 0 : 1] ?? item.code}</strong>
      <span>{marketLabel[page.locale][item.market]}</span>
    </li>)}</ul> : <p className={styles.muted}>{m.empty}</p>}
    {status === 'failed' && <p role="status">{m.failed}</p>}
    {(!loaded || loaded.after) && <Button type="button" size="compact" variant="secondary" disabled={status === 'loading'} onClick={() => void load()}>
      {status === 'loading' ? profileCopy[page.locale].loading : loaded ? m.more : m.all}
    </Button>}
  </div>
}
