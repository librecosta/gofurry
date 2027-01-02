import { guideTitle, introduction } from '../../../workspace/src/features/guide/registry'
import { useRouterState, Link as RouterLink } from '@tanstack/react-router'
import { communityLinks } from '../community-links'
import { localizedPath, type Locale } from '../locale-path'
import { footerInformationGroups } from './destinations'
import { libreCostaOrigin } from '../external-url'
import { IconLink, InternalLink, Link } from './ui/actions'
import { Tooltip } from './ui/overlays'
import { PageContainer } from './ui/page-container'
import styles from './global-footer.module.scss'

const copy = {
  en: {
    intro: 'Discover furry websites, communities and games.',
    community: 'GoFurry community',
    footer: 'GoFurry footer',
  },
  zh: {
    intro: '发现兽圈网站、社区与游戏。',
    community: 'GoFurry 社区',
    footer: 'GoFurry 页脚',
  },
} as const

const owner = { name: 'LibreCosta', href: libreCostaOrigin, lang: 'en' } as const

export function GlobalFooter({ locale }: { locale: Locale }) {
  const text = copy[locale]
  const path = useRouterState({ select: state => state.location.pathname })
  const year = new Date().getUTCFullYear()
  const years = year > 2026 ? `2026–${year}` : '2026'

  return <footer className={styles.footer} aria-label={text.footer} lang={locale === 'zh' ? 'zh-Hans' : 'en'}>
    <PageContainer centered>
      <div className={styles.columns}>
        <div className={styles.brand}>
          <div className={styles.identity}>
            <RouterLink className={styles.logo} to={localizedPath('/', locale)}><img src="/brand/gofurry-horizontal.svg" alt="GoFurry" width={128} height={32} /></RouterLink>
            <p>{text.intro}</p>
          </div>
          <nav className={styles.social} aria-label={text.community}>
            {communityLinks.map(({ label, href, icon: Icon }) =>
              <Tooltip key={href} trigger={<IconLink className={styles.socialLink} href={href} aria-label={label}><Icon /></IconLink>}>
                {label}
              </Tooltip>)}
          </nav>
        </div>
        {footerInformationGroups.map(group => <section key={group.label.en}>
          <h2>{group.label[locale]}</h2>
          <ul>{group.pages.map(page => <li key={page.path}>
            <InternalLink variant="footer" to={localizedPath(page.path, locale) + (page.path === '/support' && !path.includes('/support') ? '?from=' + encodeURIComponent(path) : '')} activeOptions={{ exact: true }}>
              {page.label[locale]}
            </InternalLink>
          </li>)}
            {group.pages.some(page => page.path === '/support') && (
              <li><Link variant="footer" href={introduction('workspace', locale)}>{guideTitle[locale]}</Link></li>
            )}
          </ul>
        </section>)}
      </div>
      <div className={styles.copyright}>
        <div className={styles.row}>
          <span lang="en">© {years} GoFurry · Explore the Furry World.</span>
          <Link className={styles.attribution} variant="footer" href={owner.href} lang={owner.lang} externalIcon>{owner.name}</Link>
        </div>
      </div>
    </PageContainer>
  </footer>
}
