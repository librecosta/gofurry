import type { ReactNode } from 'react'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { footerInformationGroups } from '../main/destinations'
import { InternalLink } from '../main/ui/actions'
import styles from './layout.module.scss'

export function InformationLayout({ title, locale, region, children }: {
  title: string; locale: Locale; region: Region; children: ReactNode
}) {
  return <div className={styles.layout}>
    <nav className={styles.navigation} aria-label={locale === 'zh' ? '信息与法律' : 'Information and legal'}>
      {footerInformationGroups.map((group, index) => {
        const labelId = `information-group-${index}`
        return <div key={group.label.en}>
          <p className={styles.groupLabel} id={labelId}>{group.label[locale]}</p>
          <ul aria-labelledby={labelId}>
            {group.pages.map(page => <li key={page.path}>
              <InternalLink className={styles.navigationLink} variant="footer" to={localizedPath(page.path, locale, region)}
                activeOptions={{ exact: true, includeSearch: false }}>
                {page.label[locale]}
              </InternalLink>
            </li>)}
          </ul>
        </div>
      })}
    </nav>
    <article className={styles.content} aria-labelledby="information-title">
      <h1 id="information-title">{title}</h1>
      {children}
    </article>
  </div>
}
