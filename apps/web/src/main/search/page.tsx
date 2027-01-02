import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import type { Locale } from '../../locale-path'
import { Button } from '../ui/actions'
import { SearchField } from '../ui/fields'
import { SectionHeader } from '../ui/editorial'
import { channelSearchHref, normalizeSearchQuery, searchChannels, searchCopy, searchHref, type CatalogSearch } from './model'
import { siteQueryInputLimit } from './query'
import { SearchResultLink } from './results'
import styles from './search.module.scss'

export function SearchPage({ q, locale, results }: { q: string; locale: Locale; results?: CatalogSearch }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState(q)
  const copy = searchCopy[locale]
  return <section className={styles.pageContent} lang={locale === 'zh' ? 'zh-Hans' : 'en'}>
    <header className={styles.pageHeader}>
      <h1>{copy.title}</h1>
      <form role="search" action={searchHref('', locale)} className={styles.pageForm} onSubmit={event => {
        event.preventDefault()
        void navigate({ href: searchHref(normalizeSearchQuery(query), locale) })
      }}>
        <SearchField hideLabel label={copy.search} placeholder={copy.placeholder} clearLabel={copy.clear}
          value={query} onValueChange={setQuery} name="q" maxLength={siteQueryInputLimit} />
        <Button type="submit">{copy.search}</Button>
      </form>
    </header>
    {results ? <div className={styles.pageGroups}>
      {searchChannels.map(channel => {
        const group = results[channel]
        return <section className={styles.pageGroup} key={channel}>
          <SectionHeader title={copy[channel]} action={{
            internal: true, href: channelSearchHref(channel, q, locale), label: channel === 'sites' ? copy.allSites : copy.allGames,
          }} />
          {'error' in group ? <p>{copy.failed}</p> : group.items.length === 0 ? <p>{copy.empty}</p> :
            <ul>{group.items.map(item => <li key={item.href}><SearchResultLink item={item} channel={channel} locale={locale} /></li>)}</ul>}
        </section>
      })}
    </div> : <p>{copy.prompt}</p>}
  </section>
}
