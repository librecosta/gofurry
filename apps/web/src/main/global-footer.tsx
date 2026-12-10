import { ChatsCircleIcon } from '@phosphor-icons/react/dist/ssr/ChatsCircle'
import { GithubLogoIcon } from '@phosphor-icons/react/dist/ssr/GithubLogo'
import { Link as RouterLink } from '@tanstack/react-router'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/dist/ssr/PaperPlaneTilt'
import { ShieldIcon } from '@phosphor-icons/react/dist/ssr/Shield'
import { XLogoIcon } from '@phosphor-icons/react/dist/ssr/XLogo'
import { goFurryTelegram, libreCostaX } from '../community-links'
import { cnDeploymentFilings, icpFilingLookup } from '../deployment-filings'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { footerInformationGroups, libreCostaOrigins } from './destinations'
import { IconLink, InternalLink, Link } from './ui/actions'
import { Tooltip } from './ui/overlays'
import { PageContainer } from './ui/page-container'
import styles from './global-footer.module.scss'

const copy = {
  en: {
    intro: 'Discover furry websites, communities and games.',
    community: 'GoFurry community',
    footer: 'GoFurry footer',
    icpPending: 'ICP filing pending',
    securityPending: 'Public security filing pending',
    securityIcon: 'Public security filing',
  },
  zh: {
    intro: '发现兽圈网站、社区与游戏。',
    community: 'GoFurry 社区',
    footer: 'GoFurry 页脚',
    icpPending: 'ICP备案待确认',
    securityPending: '公安备案待确认',
    securityIcon: '公安备案',
  },
} as const

const communityLinks = [
  { label: 'GitHub', icon: GithubLogoIcon, href: 'https://github.com/librecosta/gofurry' },
  { label: 'QQ', icon: ChatsCircleIcon, href: 'https://qm.qq.com/q/EBtWC3DH5C' },
  { label: 'Telegram', icon: PaperPlaneTiltIcon, href: goFurryTelegram, region: 'INTL' },
  { label: 'X', icon: XLogoIcon, href: libreCostaX, region: 'INTL' },
] as const

const attribution = {
  INTL: { name: 'LibreCosta', href: libreCostaOrigins.INTL, lang: 'en' },
  CN: { name: '成都远岸开物科技有限公司', href: libreCostaOrigins.CN, lang: 'zh-Hans' },
} as const

export function GlobalFooter({ locale, region, previewFilings = false }: { locale: Locale; region: Region; previewFilings?: boolean }) {
  const text = copy[locale]
  const owner = attribution[region]
  const year = new Date().getUTCFullYear()
  const years = year > 2026 ? `2026–${year}` : '2026'

  return <footer className={styles.footer} aria-label={text.footer} lang={locale === 'zh' ? 'zh-Hans' : 'en'}>
    <PageContainer>
      <div className={styles.columns}>
        <div className={styles.brand}>
          <div className={styles.identity}>
            <RouterLink className={styles.logo} to={localizedPath('/', locale, region)}><img src="/brand/gofurry-horizontal.svg" alt="GoFurry" width={128} height={32} /></RouterLink>
            <p>{text.intro}</p>
          </div>
          <nav className={styles.social} aria-label={text.community}>
            {communityLinks.filter(link => !('region' in link) || link.region === region).map(({ label, href, icon: Icon }) =>
              <Tooltip key={href} trigger={<IconLink className={styles.socialLink} href={href} aria-label={label}><Icon /></IconLink>}>
                {label}
              </Tooltip>)}
          </nav>
        </div>
        {footerInformationGroups.map(group => <section key={group.label.en}>
          <h2>{group.label[locale]}</h2>
          <ul>{group.pages.map(page => <li key={page.path}>
            <InternalLink variant="footer" to={localizedPath(page.path, locale, region)} activeOptions={{ exact: true }}>
              {page.label[locale]}
            </InternalLink>
          </li>)}</ul>
        </section>)}
      </div>
      <div className={styles.copyright}>
        <div className={styles.row}>
          <span lang="en">© {years} GoFurry · Explore the Furry World.</span>
          <Link className={styles.attribution} variant="footer" href={owner.href} lang={owner.lang} externalIcon>{owner.name}</Link>
        </div>
        {region === 'CN' && <FilingRow text={text} preview={import.meta.env.DEV && previewFilings} />}
      </div>
    </PageContainer>
  </footer>
}

function FilingRow({ text, preview }: { text: (typeof copy)[Locale]; preview: boolean }) {
  const { icp, publicSecurity } = cnDeploymentFilings
  if (!preview && !icp && !publicSecurity) return null

  return <div className={styles.filings}>
    {icp ? <Link variant="footer" href={icpFilingLookup}>{icp.number}</Link> : preview && <span>{text.icpPending}</span>}
    {publicSecurity ? <Link className={styles.publicSecurity} variant="footer" href={publicSecurity.queryUrl}
      leadingIcon={<img src={publicSecurity.icon} alt={text.securityIcon} width={12} height={12} />}>
      {publicSecurity.number}
    </Link> : preview && <span className={styles.publicSecurity}><ShieldIcon size={12} aria-hidden="true" />{text.securityPending}</span>}
  </div>
}
