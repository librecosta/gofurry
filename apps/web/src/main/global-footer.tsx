import { localizedPath, type Locale, type Region } from '../locale-path'
import { channelDestinations, tool4furryOrigins } from './destinations'
import { Link } from './ui/actions'
import { PageContainer } from './ui/page-container'
import styles from './global-footer.module.scss'

const copy = {
  en: {
    intro: 'Discover furry websites, communities and games.',
    attribution: 'A LibreCosta product.',
    products: 'Products',
    start: 'GoFurry Start',
    footer: 'GoFurry footer',
  },
  zh: {
    intro: '发现兽圈网站、社区与游戏。',
    attribution: 'LibreCosta 旗下产品。',
    products: '产品',
    start: 'GoFurry 起始页',
    footer: 'GoFurry 页脚',
  },
} as const

export function GlobalFooter({ locale, region }: { locale: Locale; region: Region }) {
  const text = copy[locale]
  const groups = [
    ...Object.values(channelDestinations).map(({ label, items }) => ({
      label: label[locale],
      links: items.map(item => ({ href: localizedPath(item.path, locale, region), label: item.label[locale] })),
    })),
    { label: text.products, links: [
      { href: localizedPath('/start', locale, region), label: text.start },
      { href: tool4furryOrigins[region], label: 'Tool4Furry' },
    ] },
  ]

  return <footer className={styles.footer} aria-label={text.footer} lang={locale === 'zh' ? 'zh-Hans' : 'en'}>
    <PageContainer>
      <div className={styles.columns}>
        <div className={styles.brand}>
          <a className={styles.logo} href="/"><img src="/brand/gofurry-horizontal.svg" alt="GoFurry" width={128} height={32} /></a>
          <p>{text.intro}</p>
          <p>{text.attribution}</p>
        </div>
        {groups.map(group => <nav key={group.label} aria-label={group.label}>
          <h2>{group.label}</h2>
          <ul>
            {group.links.map(link => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}
          </ul>
        </nav>)}
      </div>
      <p className={styles.copyright}>© {new Date().getUTCFullYear()} <Link href="https://librecosta.com/">LibreCosta</Link></p>
    </PageContainer>
  </footer>
}
