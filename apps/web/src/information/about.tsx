import { ArchiveIcon } from '@phosphor-icons/react/dist/ssr/Archive'
import { ArrowUpRightIcon } from '@phosphor-icons/react/dist/ssr/ArrowUpRight'
import { BookOpenIcon } from '@phosphor-icons/react/dist/ssr/BookOpen'
import { CompassIcon } from '@phosphor-icons/react/dist/ssr/Compass'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/ssr/SquaresFour'
import { localizedPath, type Locale } from '../locale-path'
import { channelDestinations } from '../main/destinations'
import { libreCostaOrigin, tool4furryOrigin } from '../external-url'
import { InternalLink, Link } from '../main/ui/actions'
import { MilestoneTimeline } from '../main/ui/milestone-timeline'
import actionStyles from '../main/ui/actions.module.scss'
import { cx } from '../styles/classes'
import styles from './about.module.scss'

export const aboutDescription = {
  en: 'Learn about GoFurry, a discovery and services platform for the furry community that documents how its websites and games change over time.',
  zh: '了解 GoFurry。我们为 Furry 社群提供内容发现与服务，记录兽圈网站与游戏随时间发生的变化。',
} as const

const copy = {
  en: {
    intro: [
      'GoFurry is a discovery and services platform for the furry community, available in English and Simplified Chinese at gofurry.com.',
      'From websites and communities to games and creative works, we aim to provide a starting point for exploring the furry world while documenting its evolving online ecosystem.',
    ],
    explore: 'Explore GoFurry',
    yearbooks: 'Yearbooks',
    yearbooksDescription: 'Look back at websites and games each year and discover how they have changed over time.',
    sitesYearbook: 'Sites Yearbook',
    gamesYearbook: 'Games Yearbook',
    discoveryAndArchive: 'Discovery & Archive',
    discovery: {
      title: 'Discover more works and communities',
      description: 'By continually organizing information about websites and games, we help communities, independent projects, and creators of all sizes become easier to discover.',
    },
    archive: {
      title: 'Document an evolving ecosystem',
      description: 'We record changes in website operations and technology, alongside game releases, prices, and player observations, preserving a record for the future.',
    },
    storyTitle: 'Our Story',
    story: [
      'GoFurry began as a furry web directory, bringing together websites scattered across the internet to make it easier for people to discover content that interested them.',
      'As the project grew, our focus expanded beyond website links to games, communities, and how they change over time. What began as an independent directory gradually became a long-term product initiative.',
      'We hope to provide a starting point for exploring the furry world and preserve a record of this evolving community.',
    ],
    librecosta: 'GoFurry is developed and maintained by LibreCosta.',
    tool4furry: 'A browser-based toolbox for furry creators.',
  },
  zh: {
    intro: [
      'GoFurry 是一个面向 Furry 社群的内容发现与服务平台，在 gofurry.com 提供英文及简体中文服务。',
      '从网站、社区到游戏与创意作品，我们希望为每个人提供一个探索兽圈的入口，同时记录这个不断变化的网络生态。',
    ],
    explore: '探索 GoFurry',
    yearbooks: '年鉴',
    yearbooksDescription: '回顾每一年的网站与游戏，了解它们随时间发生的变化。',
    sitesYearbook: '网站年鉴',
    gamesYearbook: '游戏年鉴',
    discoveryAndArchive: '发现与记录',
    discovery: {
      title: '发现更多作品与社区',
      description: '通过持续整理网站与游戏资料，让不同规模的社区、独立项目和创作者都能够被发现。',
    },
    archive: {
      title: '记录不断变化的生态',
      description: '记录网站的运营与技术变化、游戏的发行、价格及玩家观测，为未来保留可供回顾的资料。',
    },
    storyTitle: '我们的故事',
    story: [
      'GoFurry 最初是一个兽圈导航站，将散落在互联网中的兽圈网站整理在一起，让人们更容易发现自己感兴趣的内容。',
      '随着项目的发展，我们逐渐将目光从网站链接延伸至游戏、社区以及它们随时间发生的变化。GoFurry 也从一个独立导航项目，逐步发展为一项长期建设与运营的产品企划。',
      '我们希望为探索 Furry 世界提供一个入口，也为这个不断发展的社群留下一份可以回顾的记录。',
    ],
    librecosta: 'GoFurry 由 LibreCosta 开发与维护。',
    tool4furry: '面向 Furry 创作者的浏览器工具箱。',
  },
} as const

const products = [
  {
    path: '/sites', palette: 'blue', icon: GlobeIcon, label: channelDestinations.sites.label,
    description: {
      en: 'Discover communities, creative platforms, knowledge resources, and independent websites across the furry world.',
      zh: '发现兽圈中的社区、创作平台、知识站点与独立网站。',
    },
  },
  {
    path: '/games', palette: 'violet', icon: GameControllerIcon, label: channelDestinations.games.label,
    description: {
      en: 'Explore furry games, discover their details, release schedules, and latest updates.',
      zh: '探索 Furry 游戏，了解作品资料、发行安排与游戏动态。',
    },
  },
  {
    path: '/start', palette: 'teal', icon: SquaresFourIcon, label: { en: 'Start', zh: '起始页' },
    description: {
      en: 'Make your browser start page your own and organize the content you visit every day.',
      zh: '打造属于自己的浏览器起始页，组织日常访问的内容。',
    },
  },
] as const

const milestones = [
  {
    date: '2025-10-01',
    en: { title: 'The Beginning of GoFurry', description: 'go-furry.com went live, marking the beginning of GoFurry as a furry web directory.' },
    zh: { title: 'GoFurry 诞生', description: 'go-furry.com 正式上线，以兽圈导航站的形式开启了 GoFurry 的故事。' },
  },
  {
    date: '2026-05-16',
    en: { title: 'The GoFurry Initiative', description: 'The acquisition of gofurry.com marked the official launch of the GoFurry initiative.' },
    zh: { title: '企划正式启动', description: '购入 gofurry.com，正式启动 GoFurry 企划。' },
  },
  {
    date: '2026-10-10',
    en: { title: 'LibreCosta Established', description: "LibreCosta was formally registered, marking GoFurry's transition to company-operated development." },
    zh: { title: 'LibreCosta 成立', description: 'LibreCosta 正式注册成立，标志着 GoFurry 迈入企业化运营阶段。' },
  },
  {
    date: '2026-12-12',
    en: { title: 'GoFurry Goes Global', description: 'The new GoFurry officially launched as a unified international platform.' },
    zh: { title: 'GoFurry 国际站上线', description: '全新的 GoFurry 国际站正式上线，开启统一的国际化产品运营。' },
  },
] as const

export function About({ locale }: { locale: Locale }) {
  const text = copy[locale]

  return <div className={styles.about}>
    <section className={styles.intro} aria-labelledby="about-tagline">
      <img src="/brand/gofurry-horizontal.svg" alt="GoFurry" width={176} height={44} />
      <h2 id="about-tagline" lang="en">Explore the Furry World.</h2>
      <p>{text.intro[0]}</p>
      <p>{text.intro[1]}</p>
    </section>

    <section className={styles.section} aria-labelledby="about-explore">
      <h2 id="about-explore">{text.explore}</h2>
      <div className={styles.products}>
        {products.map(({ path, palette, icon: Icon, label, description }) => {
          const href = localizedPath(path, locale)
          const props = { className: cx(styles.card, actionStyles.revealUnderline), 'data-palette': palette }
          const content = <>
            <Icon className={styles.productIcon} aria-hidden="true" />
            <ArrowUpRightIcon className={styles.cardArrow} aria-hidden="true" />
            <h3 className={actionStyles.linkLabel}>{label[locale]}</h3>
            <p>{description[locale]}</p>
          </>
          return path === '/start'
            ? <Link key={path} {...props} href={href}>{content}</Link>
            : <InternalLink key={path} {...props} to={href}>{content}</InternalLink>
        })}
        <div className={styles.card} data-palette="amber">
          <BookOpenIcon className={styles.productIcon} aria-hidden="true" />
          <ArrowUpRightIcon className={styles.cardArrow} aria-hidden="true" />
          <h3>{text.yearbooks}</h3>
          <p>{text.yearbooksDescription}</p>
          <ul className={styles.yearbooks}>
            <li><InternalLink variant="footer" to={localizedPath('/sites/yearbook', locale)}>{text.sitesYearbook}</InternalLink></li>
            <li><InternalLink variant="footer" to={localizedPath('/games/yearbook', locale)}>{text.gamesYearbook}</InternalLink></li>
          </ul>
        </div>
      </div>
    </section>

    <section className={styles.section} aria-labelledby="about-discovery-archive">
      <h2 id="about-discovery-archive">{text.discoveryAndArchive}</h2>
      <div className={styles.principles}>
        <div>
          <CompassIcon className={styles.discoveryIcon} aria-hidden="true" />
          {locale === 'zh' && <h3 lang="en">Discovery</h3>}
          {locale === 'zh' ? <p className={styles.principleTitle}>{text.discovery.title}</p> : <h3>{text.discovery.title}</h3>}
          <p>{text.discovery.description}</p>
        </div>
        <div>
          <ArchiveIcon className={styles.archiveIcon} aria-hidden="true" />
          {locale === 'zh' && <h3 lang="en">Archive</h3>}
          {locale === 'zh' ? <p className={styles.principleTitle}>{text.archive.title}</p> : <h3>{text.archive.title}</h3>}
          <p>{text.archive.description}</p>
        </div>
      </div>
    </section>

    <section className={styles.section} aria-labelledby="about-story">
      <h2 id="about-story">{text.storyTitle}</h2>
      <div className={styles.story}>
        {text.story.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <MilestoneTimeline items={milestones.map(item => ({ date: item.date, ...item[locale] }))} />
    </section>

    <section className={styles.section} aria-labelledby="about-librecosta">
      <h2 id="about-librecosta">
        <Link className={styles.librecosta} variant="footer" href={libreCostaOrigin} lang="en" externalIcon>
          LibreCosta
        </Link>
      </h2>
      <p>{text.librecosta}</p>
      <Link className={styles.relatedProduct} variant="footer" href={tool4furryOrigin} externalIcon
        leadingIcon={<span className={styles.toolLogo} aria-hidden="true" />}>
        <strong lang="en">Tool4Furry</strong>
        <span className={styles.relatedDescription}>{text.tool4furry}</span>
      </Link>
    </section>
  </div>
}
