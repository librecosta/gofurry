import { GithubLogoIcon } from '@phosphor-icons/react/dist/ssr/GithubLogo'
import { Link as RouterLink } from '@tanstack/react-router'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/dist/ssr/PaperPlaneTilt'
import { ShieldIcon } from '@phosphor-icons/react/dist/ssr/Shield'
import { cnDeploymentFilings, icpFilingLookup } from '../deployment-filings'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { IconLink, Link } from './ui/actions'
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
  { label: 'Telegram', icon: PaperPlaneTiltIcon, href: 'https://t.me/GoFurryOfficial', region: 'INTL' },
] as const

const informationGroups = [
  { label: { en: 'Information', zh: '信息' }, pages: [
    { path: '/about', label: { en: 'About', zh: '关于我们' } },
    { path: '/advertising', label: { en: 'Advertising', zh: '广告合作' } },
    { path: '/contact', label: { en: 'Contact', zh: '联系我们' } },
  ] },
  { label: { en: 'Legal', zh: '法律' }, pages: [
    { path: '/terms', label: { en: 'Terms of Service', zh: '服务条款' } },
    { path: '/privacy', label: { en: 'Privacy Policy', zh: '隐私政策' } },
    { path: '/legal', label: { en: 'Legal Notice', zh: '法律声明' } },
  ] },
] as const

const attribution = {
  INTL: { name: 'LibreCosta', href: 'https://librecosta.com/', lang: 'en' },
  CN: { name: '成都远岸开物科技有限公司', href: 'https://librecosta.cn/', lang: 'zh-Hans' },
} as const

export function GlobalFooter({ locale, region, preview = false }: { locale: Locale; region: Region; preview?: boolean }) {
  const text = copy[locale]
  const owner = attribution[region]
  const year = new Date().getUTCFullYear()
  const years = year > 2026 ? `2026–${year}` : '2026'
  const showPreview = import.meta.env.DEV && preview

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
        {showPreview && informationGroups.map(group => <section key={group.label.en}>
          <h2>{group.label[locale]}</h2>
          <ul>{group.pages.map(page => <li key={page.path}>{page.label[locale]}</li>)}</ul>
        </section>)}
      </div>
      <div className={styles.copyright}>
        <div className={styles.row}>
          <span lang="en">© {years} GoFurry · Explore the Furry World.</span>
          <Link className={styles.attribution} variant="external" href={owner.href} lang={owner.lang}>{owner.name}</Link>
        </div>
        {region === 'CN' && <FilingRow text={text} preview={showPreview} />}
      </div>
    </PageContainer>
  </footer>
}

function FilingRow({ text, preview }: { text: (typeof copy)[Locale]; preview: boolean }) {
  const { icp, publicSecurity } = cnDeploymentFilings
  if (!preview && !icp && !publicSecurity) return null

  return <div className={styles.filings}>
    {icp ? <Link href={icpFilingLookup}>{icp.number}</Link> : preview && <span>{text.icpPending}</span>}
    {publicSecurity ? <Link className={styles.publicSecurity} href={publicSecurity.queryUrl}>
      <img src={publicSecurity.icon} alt={text.securityIcon} width={12} height={12} />{publicSecurity.number}
    </Link> : preview && <span className={styles.publicSecurity}><ShieldIcon size={12} aria-hidden="true" />{text.securityPending}</span>}
  </div>
}
