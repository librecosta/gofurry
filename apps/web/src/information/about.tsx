import { BookOpenIcon } from '@phosphor-icons/react/dist/ssr/BookOpen'
import { GameControllerIcon } from '@phosphor-icons/react/dist/ssr/GameController'
import { GlobeIcon } from '@phosphor-icons/react/dist/ssr/Globe'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/ssr/SquaresFour'
import { localizedPath, type Locale, type Region } from '../locale-path'
import { channelDestinations } from '../main/destinations'
import { InternalLink, Link } from '../main/ui/actions'
import styles from './about.module.scss'

export const aboutDescription = {
  en: 'Discover furry websites and games. See how they change over time.',
  zh: '发现兽圈网站与游戏，记录它们随时间发生的变化。',
} as const

const copy = {
  en: {
    explore: 'Explore GoFurry',
    yearbooks: 'Yearbooks',
    sitesYearbook: 'Sites Yearbook',
    gamesYearbook: 'Games Yearbook',
    history: 'Development history',
    milestones: [
      'The Sites and Games channels opened.',
      'The Sites and Games Yearbooks brought together annual records and observations.',
      'The Games Calendar added release schedules and community events.',
    ],
    librecosta: 'GoFurry is a LibreCosta product.',
  },
  zh: {
    explore: '探索 GoFurry',
    yearbooks: '年鉴',
    sitesYearbook: '网站年鉴',
    gamesYearbook: '游戏年鉴',
    history: '发展历程',
    milestones: [
      '上线网站与游戏频道。',
      '推出网站与游戏年鉴，汇总年度记录与观测。',
      '推出游戏日历，展示发行安排和社区活动。',
    ],
    librecosta: 'GoFurry 是 LibreCosta 旗下产品。',
  },
} as const

const products = [
  {
    path: '/sites', palette: 'blue', icon: GlobeIcon, label: channelDestinations.sites.label,
    description: { en: 'Discover furry websites and communities.', zh: '发现兽圈网站与社区。' },
  },
  {
    path: '/games', palette: 'violet', icon: GameControllerIcon, label: channelDestinations.games.label,
    description: { en: 'Explore furry games and their releases.', zh: '探索兽圈游戏与发行动态。' },
  },
  {
    path: '/start', palette: 'teal', icon: SquaresFourIcon, label: { en: 'Start', zh: '起始页' },
    description: { en: 'A personal start page for everyday browsing.', zh: '用于日常浏览的个性化起始页。' },
  },
] as const

export function About({ locale, region }: { locale: Locale; region: Region }) {
  const text = copy[locale]

  return <div className={styles.about}>
    <section className={styles.intro} aria-labelledby="about-tagline">
      <img src="/brand/gofurry-horizontal.svg" alt="GoFurry" width={176} height={44} />
      <h2 id="about-tagline" lang="en">Explore the Furry World.</h2>
      <p>{aboutDescription[locale]}</p>
    </section>

    <section className={styles.section} aria-labelledby="about-explore">
      <h2 id="about-explore">{text.explore}</h2>
      <div className={styles.products}>
        {products.map(({ path, palette, icon: Icon, label, description }) =>
          <InternalLink className={styles.card} data-palette={palette} key={path} to={localizedPath(path, locale, region)}
            reloadDocument={path === '/start'}>
            <Icon className={styles.productIcon} aria-hidden="true" />
            <h3>{label[locale]}</h3>
            <p>{description[locale]}</p>
          </InternalLink>,
        )}
        <div className={styles.card} data-palette="amber">
          <BookOpenIcon className={styles.productIcon} aria-hidden="true" />
          <h3>{text.yearbooks}</h3>
          <ul className={styles.yearbooks}>
            <li><InternalLink variant="footer" to={localizedPath('/sites/yearbook', locale, region)}>{text.sitesYearbook}</InternalLink></li>
            <li><InternalLink variant="footer" to={localizedPath('/games/yearbook', locale, region)}>{text.gamesYearbook}</InternalLink></li>
          </ul>
        </div>
      </div>
    </section>

    <section className={styles.section} aria-labelledby="about-history">
      <h2 id="about-history">{text.history}</h2>
      <ol className={styles.history}>
        {text.milestones.map(milestone => <li key={milestone}>{milestone}</li>)}
      </ol>
    </section>

    <section className={styles.section} aria-labelledby="about-librecosta">
      <h2 id="about-librecosta">
        <Link className={styles.librecosta} variant="footer" href="https://librecosta.com/" lang="en" externalIcon>
          LibreCosta
        </Link>
      </h2>
      <p>{text.librecosta}</p>
    </section>
  </div>
}
